#!/usr/bin/env bash
# Checks that a built server image can take over the volume of an older release:
# its user has the IDs that own each existing volume, and it starts and writes
# on a volume that the last release made. 0.10.0 could do neither.
#
#   scripts/check-image.sh <image>
set -euo pipefail

image=${1:?usage: scripts/check-image.sh <image>}
repo=ghcr.io/tatuarvela/manifesto-server
owner=100:101

ids=$(docker run --rm --entrypoint sh "$image" -c 'echo "$(id -u):$(id -g)"')
if [ "$ids" != "$owner" ]; then
  echo "The image runs as $ids, and the files of existing volumes belong to $owner." >&2
  echo "Do not change $owner: see the comment in packages/server/Dockerfile." >&2
  exit 1
fi
echo "The image runs as $ids."

# `latest` is the last release. The version in the repository is not: a release
# PR names an image that does not exist yet.
previous=$repo:latest
docker pull --quiet "$previous" >/dev/null
version=$(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.version" }}' "$previous")
# The one release with other IDs. Its own volumes need a chown (deployment.md).
if [ "$version" = 0.10.0 ]; then
  previous=$repo:0.9.0
  docker pull --quiet "$previous" >/dev/null
fi

name=manifesto-check-image-$$
trap 'docker rm --force "$name" >/dev/null 2>&1 || true; docker volume rm --force "$name" >/dev/null 2>&1 || true' EXIT
docker volume create "$name" >/dev/null

# Starts an image on the volume, and registers an account, which is a write.
run() {
  local from=$1 account=$2
  docker run --detach --name "$name" --volume "$name:/app/data" "$from" >/dev/null
  if ! docker exec --env ACCOUNT="$account" "$name" node -e '
    const base = "http://127.0.0.1:3001/api/v1";
    const pause = () => new Promise((done) => setTimeout(done, 500));
    let up = false;
    for (let i = 0; i < 60 && !up; i++) {
      up = await fetch(`${base}/health`).then((r) => r.ok, () => false);
      if (!up) await pause();
    }
    if (!up) throw new Error("the server did not start");
    const res = await fetch(`${base}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: process.env.ACCOUNT, password: "password-1234" }),
    });
    if (res.status !== 201) throw new Error(`register answered ${res.status}`);
  ' --input-type=module; then
    echo "$from could not write to the volume:" >&2
    docker logs "$name" >&2
    exit 1
  fi
  docker rm --force "$name" >/dev/null
}

run "$previous" before
run "$image" after
echo "It starts and writes on a volume from $previous."
