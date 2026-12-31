#!/bin/bash
# Build a relocatable pair for the macOS package only. No media download at runtime.
set -euo pipefail
source "$(dirname "$0")/ffmpeg-source.sh"
output=${1:?Expected an output directory, --cache-key or --warm-cache}
cache="$PWD/.cache/ffmpeg-mac"
export MACOSX_DEPLOYMENT_TARGET=13.0
brew_root=$(brew --prefix)
packages=(x264 libvpx opus dav1d zimg zvbi xz gettext libpng)
archives=(x264/libx264 libvpx/libvpx opus/libopus zimg/libzimg zvbi/libzvbi xz/liblzma gettext/libintl libpng/libpng)
dav1d="$brew_root/opt/dav1d/lib/libdav1d.dylib"
# Use one fingerprint for local builds and CI. Do not include the checkout path.
identity=$(
  set -e
  shasum -a 256 < "$0"
  shasum -a 256 < "$(dirname "$0")/ffmpeg-source.sh"
  uname -sm
  xcrun --show-sdk-version
  xcrun --show-sdk-build-version
  clang --version
  printf '%s\n' "${CC:-}" "${CXX:-}" "${CFLAGS:-}" "${CXXFLAGS:-}" "${CPPFLAGS:-}" "${LDFLAGS:-}"
  for pkg in "${packages[@]}"; do
    (cd "$brew_root/opt/$pkg" && pwd -P) || { echo "Missing $pkg. Run brew install $pkg" >&2; exit 1; }
  done
  for lib in "${archives[@]}"; do
    shasum -a 256 "$brew_root/opt/${lib%/*}/lib/${lib#*/}.a"
  done
  shasum -a 256 "$dav1d"
)
key=$(printf '%s' "$identity" | shasum -a 256 | cut -d' ' -f1)
if [[ "$output" == --cache-key ]]; then
  echo "$key"
  exit 0
fi

entry="$cache/$key"
mkdir -p "$cache"
manifest() (
  cd "$1" || exit 1
  export LC_ALL=C
  find . -type f -print | sort | xargs shasum -a 256
)
copy_tools() {
  if [[ "$output" != --warm-cache ]]; then
    mkdir -p "$output"
    cp -R "$entry/bin/." "$output/"
  fi
}
# Regenerate the file list too, so a partial restore or extra file is a miss.
if [[ -s "$entry/SHA256SUMS" && -x "$entry/bin/ffmpeg" && -x "$entry/bin/ffprobe" ]] &&
   [[ -z $(find "$entry/bin" -type l -print) ]] &&
   actual=$(manifest "$entry/bin") && [[ "$actual" == "$(< "$entry/SHA256SUMS")" ]]; then
  echo "Using verified FFmpeg $version cache ($key)"
  copy_tools
  exit 0
fi
echo "FFmpeg cache missing or invalid. Building $version from source ($key)"

# FFmpeg makefiles require a build path without spaces.
work=$(mktemp -d /tmp/picpress-media.XXXXXXXX)
trap 'rm -r "$work"' EXIT
archive="$cache/ffmpeg-$version.tar.xz"
fetch_source "$url" "$sha256" "$archive"
tar xf "$archive" -C "$work"
cd "$work/ffmpeg-$version"
mkdir -p "$work/static" "$work/bin/fflib" "$work/bin/licenses"
# Link the codec archives once into libav*. dav1d ships only a dylib on Homebrew.
for lib in "${archives[@]}"; do
  cp -L "$brew_root/opt/${lib%/*}/lib/${lib#*/}.a" "$work/static/"
done
./configure --prefix="$work/installed" --install-name-dir=@executable_path/fflib \
  --enable-shared --disable-static --disable-autodetect --disable-doc --disable-debug --disable-ffplay \
  --enable-gpl --enable-version3 --enable-gray --enable-videotoolbox --enable-audiotoolbox \
  --enable-zlib --enable-bzlib --enable-lzma --enable-iconv --enable-libxml2 --enable-libzvbi \
  --enable-libdav1d --enable-libopus --enable-libvpx --enable-libx264 --enable-libzimg \
  --extra-cflags="-I$brew_root/opt/xz/include" \
  --extra-ldflags="-L$work/static -Wl,-headerpad_max_install_names" --extra-libs="-lc++ -liconv"
make -j"$(sysctl -n hw.ncpu)" install
cp "$work/installed/bin/"{ffmpeg,ffprobe} "$work/bin/"
# Keep exactly the install-name version of each library, without symlink copies.
for lib in "$work"/installed/lib/*.dylib; do
  [[ -L "$lib" ]] && continue
  name=$(otool -D "$lib" | tail -1)
  cp "$lib" "$work/bin/fflib/${name##*/}"
done
old=$(otool -D "$dav1d" | tail -1)
new="@executable_path/fflib/${old##*/}"
cp -L "$dav1d" "$work/bin/fflib/${old##*/}"
chmod u+w "$work/bin/fflib/"*
install_name_tool -id "$new" "$work/bin/fflib/${old##*/}"
for file in "$work/bin/"{ffmpeg,ffprobe} "$work"/bin/fflib/libav*.dylib; do
  install_name_tool -change "$old" "$new" "$file"
done
cp COPYING.GPLv3 "$work/bin/licenses/ffmpeg-LICENSE"
for pkg in "${packages[@]}"; do
  for file in "$brew_root/opt/$pkg/"{LICENSE,COPYING,COPYING.*}; do
    [[ -f "$file" ]] && cp "$file" "$work/bin/licenses/$pkg-${file##*/}"
  done
done
printf '%s\n' "$url" "$sha256" "$identity" > "$work/bin/licenses/ffmpeg-BUILDINFO.txt"
cd "$OLDPWD"
manifest "$work/bin" > "$work/SHA256SUMS"
rm -rf "$entry"
mkdir -p "$entry"
cp -R "$work/bin" "$entry/"
cp "$work/SHA256SUMS" "$entry/"
copy_tools
if [[ "$output" == --warm-cache && -n ${GITHUB_OUTPUT:-} ]]; then
  echo 'rebuilt=true' >> "$GITHUB_OUTPUT"
fi
