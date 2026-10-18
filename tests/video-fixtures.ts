import type { Page } from '@playwright/test'
export const inputID = 'a'.repeat(48)
export const mediaID = 'b'.repeat(48)
export const jobID = 'c'.repeat(48)
export const outputMediaID = 'd'.repeat(48)
export const videoInfo = {
  name: 'clip.mp4', size: 5_000_000, duration: 20, width: 1920, height: 1080,
  fps: 29.97, frameRate: '30000/1001', videoCodec: 'h264', videoBitrate: 2_000_000, videoIndex: 0,
  audio: [{ index: 1, codec: 'aac', language: 'eng', title: '', channels: 2, bitrate: 128000, default: true }],
  subtitleCount: 0, extraVideoCount: 0, hdr: '', rotation: 0,
}
export async function mockVideoInput(page: Page, info = videoInfo) {
  await page.route('**/api/video/inputs', route => route.fulfill({ json: { id: inputID, info, previewUrl: `/api/video/media/${mediaID}` } }))
  await page.route('**/api/video/media/**', route => route.fulfill({ status: 415, body: 'preview unavailable' }))
}
