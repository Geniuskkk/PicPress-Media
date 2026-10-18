export const videoZh = {
  videoPlus: {
    localOnly: '本地处理 · 文件不会上传到外部服务', replace: '替换视频', save: '保存视频', reveal: '打开所在文件夹',
    reading: '正在读取视频', readingHint: '正在检查视频信息。大文件直接从磁盘读取，可以随时取消。', noPreview: '当前格式暂不支持预览', noPreviewHint: '预览不可用不影响支持该格式的压缩任务。你仍可以处理和保存视频。',
    saving: '正在保存视频…', progress: '视频处理进度', elapsed: '已用时间 {time}', attempt: '第 {count} 次编码', result: '处理结果', reduced: '减少 {percent}%', increased: '体积增加 {percent}%',
    metTarget: '已达到目标体积：不超过 {target}', missedTarget: '未达到目标体积：目标 {target}，实际 {actual}', missedHint: '已完成自动调整。可以保存当前结果，或降低分辨率、移除音频、放宽体积后重新处理。', dirty: '设置已更改，需要重新处理。当前预览和保存仍使用上次结果。',
    audioTracks: '{count} 条音轨', hdrHint: '此视频为 HDR，输出将转换为通用 SDR，并保持正确观看方向。', mode: '压缩模式', qualityMode: '画质优先', sizeMode: '目标体积', bitrateMode: '指定视频平均码率',
    smaller: '更小体积', balanced: '均衡', clearer: '更清晰', qualityHint: '画质越高，结果通常越大；实际体积随视频内容变化。', targetMB: '目标体积 (MB)', availableBitrate: '估算可用视频码率：{rate} kbps', targetHint: '以实际文件大小校验，超限最多自动重试两次。不会自动改变尺寸或帧率。',
    videoBitrate: '视频平均码率 (Mbps)', estimated: '预估体积：约 {size}', bitrateHint: '范围 0.1–100 Mbps。实际码率随画面波动，体积为估算值，包含音频。', resolution: '输出分辨率', originalSize: '保持原尺寸', resizeHint: '保持画面比例，只缩小、不放大。', frameRate: '输出帧率', originalFPS: '保持原帧率',
    audio: '声音', noAudio: '原视频没有音轨', keepAudio: '保留声音', mute: '静音导出', audioTrack: '选择音轨', audioAdvanced: '高级音频设置', audioBitrate: '音频码率', automatic: '自动', audioEffective: '本次音频码率：{rate} kbps', tracksHint: '检测到 {audio} 条音轨、{subtitles} 条字幕。仅保留所选音轨和主视频，字幕及其他轨道不会导出。',
    speed: '压缩速度', fast: '快速', standard: '标准', slow: '慢速', reset: '恢复默认设置', limit: '单个视频最大 10 GB · MP4 / MOV / WebM / MKV 等',
  },
  videoStages: { cancelling: '正在取消…', preparing: '准备处理…', encoding: '正在编码…', retrying: '正在调整码率并重新编码…', verifying: '正在校验结果…', done: '处理完成', cancelled: '任务已取消', error: '处理失败' },
  videoErrors: {
    fileTooLarge: '视频超过 10 GB 上限，请选择更小的文件。', fileUnavailable: '无法读取源视频，请检查文件是否存在及读取权限。', invalidVideo: '没有找到有效视频轨，请选择可读取的视频文件。', invalidDuration: '无法确定视频时长，请检查文件是否完整。', probeFailed: '无法读取视频信息，请检查文件是否完整或格式受支持。',
    invalidSettings: '参数无效，请检查目标体积、码率、尺寸和帧率。', frameRateIncrease: '输出帧率不能高于原视频帧率。', invalidAudioTrack: '所选音轨不可用，请重新选择音轨。', unsupportedHDR: '暂不支持此 HDR 类型（如杜比视界）。请选择普通 SDR 或 PQ / HLG 视频。', hdrUnavailable: '当前编码器缺少 HDR 转 SDR 所需滤镜，请更换兼容的视频或应用安装包。',
    encoderUnavailable: '无法启动本地视频编码器，请检查应用安装是否完整。', processingFailed: '视频压缩失败，请检查设置或更换视频后重试。', diskSpace: '磁盘空间不足，请释放临时目录或保存位置的空间后重试。', uploadFailed: '读取视频中断，请重新选择文件。', forbidden: '本地视频会话校验失败，请重新打开应用。', notFound: '此视频结果已释放，请重新处理。', unavailable: '视频任务服务不可用，请重新打开应用。', busy: '请等待当前视频任务完成，或先取消任务。', connectionLost: '暂时无法连接本地任务服务，正在重试。任务状态尚未更新。',
    sourceOverwrite: '保存位置不能覆盖源视频，请选择其他文件名或位置。', destinationChanged: '保存期间目标文件发生变化，未覆盖该文件，请重新保存。', saveFailed: '保存失败，请检查保存位置和写入权限。', cancelled: '任务已取消。',
  },
}
export const videoEn: typeof videoZh = {
  videoPlus: {
    localOnly: 'Processed locally · Your files stay on your computer', replace: 'Replace video', save: 'Save video', reveal: 'Show in folder',
    reading: 'Reading video', readingHint: 'Checking video details. Large files are read from disk. You can cancel at any time.', noPreview: 'Preview is unavailable for this format', noPreviewHint: 'Preview support is separate from encoding support. You can still process and save compatible videos.',
    saving: 'Saving video…', progress: 'Video processing progress', elapsed: 'Elapsed {time}', attempt: 'Encoding attempt {count}', result: 'Result', reduced: '{percent}% smaller', increased: '{percent}% larger',
    metTarget: 'Target met: no larger than {target}', missedTarget: 'Target not met: target {target}, actual {actual}', missedHint: 'Automatic adjustments are complete. Save this result, or lower the resolution, remove audio, or increase the size limit and try again.', dirty: 'Settings changed. Process again to apply them. Preview and Save still use the previous result.',
    audioTracks: '{count} audio track | {count} audio tracks', hdrHint: 'This HDR video will be converted to compatible SDR while retaining its viewing orientation.', mode: 'Compression mode', qualityMode: 'Quality first', sizeMode: 'Target size', bitrateMode: 'Video average bitrate',
    smaller: 'Smaller', balanced: 'Balanced', clearer: 'Clearer', qualityHint: 'Higher quality usually creates larger files. The actual size depends on the content.', targetMB: 'Target size (MB)', availableBitrate: 'Estimated video bitrate budget: {rate} kbps', targetHint: 'Checks the actual file size and retries up to twice if needed. Resolution and frame rate are not changed automatically.',
    videoBitrate: 'Video average bitrate (Mbps)', estimated: 'Estimated size: about {size}', bitrateHint: 'Range: 0.1–100 Mbps. Bitrate varies with the scene. Size is an estimate including audio.', resolution: 'Output resolution', originalSize: 'Keep original size', resizeHint: 'Preserves proportions. Downscales only.', frameRate: 'Output frame rate', originalFPS: 'Keep original frame rate',
    audio: 'Audio', noAudio: 'This video has no audio track', keepAudio: 'Keep audio', mute: 'Mute output', audioTrack: 'Audio track', audioAdvanced: 'Advanced audio settings', audioBitrate: 'Audio bitrate', automatic: 'Automatic', audioEffective: 'Audio bitrate for this job: {rate} kbps', tracksHint: 'Found {audio} audio tracks and {subtitles} subtitle tracks. Only the selected audio and main video are exported. Subtitles and other tracks are removed.',
    speed: 'Encoding speed', fast: 'Fast', standard: 'Standard', slow: 'Slow', reset: 'Restore defaults', limit: 'Up to 10 GB per video · MP4 / MOV / WebM / MKV and more',
  },
  videoStages: { cancelling: 'Cancelling…', preparing: 'Preparing…', encoding: 'Encoding…', retrying: 'Adjusting bitrate and encoding again…', verifying: 'Checking the result…', done: 'Complete', cancelled: 'Task cancelled', error: 'Processing failed' },
  videoErrors: {
    fileTooLarge: 'This video exceeds the 10 GB limit. Choose a smaller file.', fileUnavailable: 'Could not read the source video. Check that it exists and is readable.', invalidVideo: 'No valid video track was found. Choose a readable video file.', invalidDuration: 'Could not determine the duration. Check that the video is complete.', probeFailed: 'Could not read video details. Check that the file is complete and supported.',
    invalidSettings: 'Invalid settings. Check the target size, bitrate, dimensions and frame rate.', frameRateIncrease: 'Output frame rate cannot exceed the source frame rate.', invalidAudioTrack: 'The selected audio track is unavailable. Choose another track.', unsupportedHDR: 'This HDR type, including Dolby Vision, is not supported yet. Choose SDR or PQ / HLG video.', hdrUnavailable: 'The encoder is missing filters required for HDR to SDR conversion. Use a compatible video or application build.',
    encoderUnavailable: 'Could not start the local encoder. Check the application installation.', processingFailed: 'Could not compress this video. Check the settings or try another file.', diskSpace: 'Not enough disk space. Free space in the temporary or save location and try again.', uploadFailed: 'Reading the video was interrupted. Choose the file again.', forbidden: 'The local video session could not be verified. Reopen the application.', notFound: 'This video result has been released. Process the video again.', unavailable: 'The video task service is unavailable. Reopen the application.', busy: 'Wait for the current video task to finish, or cancel it first.', connectionLost: 'The local task service is temporarily unreachable. Reconnecting; the task status has not updated.',
    sourceOverwrite: 'The save location would overwrite a source video. Choose another name or location.', destinationChanged: 'The destination changed while saving and was not overwritten. Save again.', saveFailed: 'Could not save. Check the location and write permissions.', cancelled: 'Task cancelled.',
  },
}
