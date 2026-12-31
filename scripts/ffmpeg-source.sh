# Shared upstream release for the native Linux and macOS builds.
version=9.0.2
sha256=8c3850283eb25fa026482078a04051e0be17347b09ef81a0849bec15a96e002e
url="https://ffmpeg.org/releases/ffmpeg-$version.tar.xz"

# Verify both restored archives and fresh downloads before extraction.
fetch_source() {
  local src=$1 expected=$2 dest=$3
  local check=(sha256sum -c -)
  if [[ $(uname -s) == Darwin ]]; then check=(shasum -a 256 -c -); fi
  if [[ ! -f "$dest" ]] || ! echo "$expected  $dest" | "${check[@]}"; then
    curl -fsSL --proto '=https' --retry 3 --max-time 180 "$src" -o "$work/source.tmp"
    echo "$expected  $work/source.tmp" | "${check[@]}"
    mv "$work/source.tmp" "$dest"
  fi
}
