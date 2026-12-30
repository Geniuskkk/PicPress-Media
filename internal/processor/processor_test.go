package processor

import (
	"bytes"
	"image"
	"image/png"
	"testing"

	"github.com/h2non/bimg"
)

func TestWatermarkAVIFStripsEXIF(t *testing.T) {
	if !bimg.IsTypeSupportedSave(bimg.AVIF) {
		t.Skip("libvips has no AVIF encoder")
	}
	var input bytes.Buffer
	if err := png.Encode(&input, image.NewNRGBA(image.Rect(0, 0, 64, 48))); err != nil {
		t.Fatal(err)
	}
	data, mime, err := Process(&input, Params{Format: "avif", Quality: 100, StripMetadata: true})
	if err != nil {
		t.Fatal(err)
	}
	if mime != "image/avif" || len(data) < 12 || string(data[4:12]) != "ftypavif" {
		t.Fatalf("expected AVIF output, got %s (%d bytes)", mime, len(data))
	}
	if bytes.Contains(data, []byte("Exif")) {
		t.Fatal("unexpected EXIF in watermarked image")
	}
}
