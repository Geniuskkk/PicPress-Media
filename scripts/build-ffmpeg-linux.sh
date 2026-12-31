#!/bin/bash
# Native x86-64 build for Debian and Fedora. Keep private libraries next to the tools.
set -euo pipefail
source "$(dirname "$0")/ffmpeg-source.sh"
[[ $(uname -sm) == 'Linux x86_64' ]] || { echo 'Linux x64 required' >&2; exit 1; }
x264=b35605ace3ddf7c1a5d67a2eb553f034aef41d55
x264_sha=6eeb82934e69fd51e043bd8c5b0d152839638d1ce7aa4eea65a3fedcf83ff224
x264_url="https://code.videolan.org/videolan/x264/-/archive/$x264/x264-$x264.tar.bz2"
cache="$PWD/.cache/ffmpeg-linux"
identity=$(
  set -e
  cat "$0" "$(dirname "$0")/ffmpeg-source.sh" /etc/os-release | sha256sum
  gcc --version
  pkg-config --modversion vpx opus zimg aom zlib liblzma
  printf '%s\n' "${CC:-}" "${CFLAGS:-}" "${LDFLAGS:-}"
)
key=$(printf '%s' "$identity" | sha256sum | cut -d' ' -f1)
if [[ "$1" == --cache-key ]]; then
  echo "$key"
  exit 0
fi
output=$(realpath -m "$1")
mkdir -p "$cache" "$output"
entry="$cache/$key"
manifest() (cd "$1" && export LC_ALL=C && find . -type f -print0 | sort -z | xargs -0 sha256sum)
if [[ -s "$entry/SHA256SUMS" && -x "$entry/bin/ffmpeg" && -x "$entry/bin/ffprobe" ]] &&
   [[ -z $(find "$entry/bin" -type l -print) ]] &&
   actual=$(manifest "$entry/bin") && [[ "$actual" == "$(< "$entry/SHA256SUMS")" ]]; then
  echo "Using verified FFmpeg $version cache ($key)"
  cp -R "$entry/bin/." "$output/"
  exit 0
fi

work=$(mktemp -d /tmp/picpress-media.XXXXXXXX)
trap 'rm -r "$work"' EXIT
fetch_source "$url" "$sha256" "$cache/ffmpeg-$version.tar.xz"
fetch_source "$x264_url" "$x264_sha" "$cache/x264-$x264.tar.bz2"
tar xf "$cache/ffmpeg-$version.tar.xz" -C "$work"
tar xf "$cache/x264-$x264.tar.bz2" -C "$work"
jobs=$(nproc)
prefix="$work/install"
bin="$work/bin"
mkdir -p "$bin/fflib" "$bin/licenses"
cd "$work/x264-$x264"
./configure --prefix="$prefix" --enable-static --enable-pic --disable-cli --disable-opencl
make -j"$jobs" install
cp COPYING "$bin/licenses/x264-COPYING"
cd "$work/ffmpeg-$version"
export PKG_CONFIG_PATH="$prefix/lib/pkgconfig${PKG_CONFIG_PATH:+:$PKG_CONFIG_PATH}"
./configure --prefix="$prefix" --disable-autodetect --disable-doc --disable-debug --disable-ffplay \
  --enable-shared --disable-static --enable-gpl --enable-version3 --enable-gray \
  --enable-zlib --enable-bzlib --enable-lzma --enable-iconv --enable-libaom \
  --enable-libvpx --enable-libopus --enable-libx264 --enable-libzimg
make -j"$jobs" install
cp COPYING.GPLv3 "$bin/licenses/ffmpeg-LICENSE"
printf '%s\n' "$url" "$sha256" "$x264_url" "$x264_sha" "$identity" > "$bin/licenses/ffmpeg-BUILDINFO.txt"
cp "$prefix/bin/"{ffmpeg,ffprobe} "$bin/"
# Copy by SONAME, with no development symlinks or absolute build paths.
copy_library() {
  local soname
  soname=$(patchelf --print-soname "$1")
  cp -L "$1" "$bin/fflib/$soname"
}
for lib in "$prefix"/lib/*.so; do copy_library "$lib"; done
for pkg in aom vpx opus zimg; do
  # Some vpx.pc files report /usr/lib even on multiarch installations.
  lib=$(readlink -f "$(gcc -print-file-name="lib$pkg.so")")
  copy_library "$lib"
  if command -v dpkg-query >/dev/null; then
    owner=$(dpkg-query -S "$lib" | cut -d: -f1)
    cp "/usr/share/doc/$owner/copyright" "$bin/licenses/$pkg-copyright"
  else
    rpm -qlf "$lib" | while read -r file; do
      if [[ "$file" == /usr/share/licenses/* && -f "$file" ]]; then
        cp "$file" "$bin/licenses/$pkg-${file##*/}"
      fi
    done
  fi
done
for tool in "$bin/"{ffmpeg,ffprobe}; do patchelf --set-rpath '$ORIGIN/fflib' "$tool"; done
for lib in "$bin"/fflib/*.so.*; do patchelf --set-rpath '$ORIGIN' "$lib"; done
for tool in "$bin/"{ffmpeg,ffprobe}; do env -u LD_LIBRARY_PATH "$tool" -version; done
manifest "$bin" > "$work/SHA256SUMS"
rm -rf "$entry"
mkdir -p "$entry"
cp -R "$bin" "$work/SHA256SUMS" "$entry/"
cp -R "$bin/." "$output/"
