const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
const ffprobePath = require('@ffprobe-installer/ffprobe').path;
const path = require('path');
const fs = require('fs');

ffmpeg.setFfmpegPath(ffmpegPath);
ffmpeg.setFfprobePath(ffprobePath);

class FFmpegHandler {
  constructor() {
    this.activeProcesses = new Map();
  }

  async getVideoInfo(filePath) {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (err) {
          console.warn('ffprobe error for file:', filePath, err.message);
          resolve(null); // Resolve with null on error
          return;
        }

        const videoStream = metadata.streams.find(stream => stream.codec_type === 'video');
        const audioStream = metadata.streams.find(stream => stream.codec_type === 'audio');

        const info = {
          duration: parseFloat(metadata.format.duration),
          size: parseInt(metadata.format.size),
          bitrate: parseInt(metadata.format.bit_rate),
          format: metadata.format.format_name,
          video: videoStream ? {
            codec: videoStream.codec_name,
            width: videoStream.width,
            height: videoStream.height,
            fps: eval(videoStream.r_frame_rate),
            bitrate: videoStream.bit_rate
          } : null,
          audio: audioStream ? {
            codec: audioStream.codec_name,
            sampleRate: audioStream.sample_rate,
            channels: audioStream.channels,
            bitrate: audioStream.bit_rate
          } : null
        };

        resolve(info);
      });
    });
  }

  async trimVideo(inputPath, outputPath, startTime, endTime) {
    return new Promise((resolve, reject) => {
      const processId = Date.now().toString();

      const command = ffmpeg(inputPath)
        .seekInput(startTime)
        .duration(endTime - startTime)
        .videoCodec('libx264')
        .audioCodec('aac')
        .format('mp4')
        .on('start', (commandLine) => {
          console.log('FFmpeg command:', commandLine);
        })
        .on('progress', (progress) => {
          console.log('Processing: ' + progress.percent + '% done');
        })
        .on('end', () => {
          console.log('Trimming finished');
          this.activeProcesses.delete(processId);
          resolve(outputPath);
        })
        .on('error', (err) => {
          console.error('Error during trimming:', err);
          this.activeProcesses.delete(processId);
          reject(err);
        });

      this.activeProcesses.set(processId, command);
      command.save(outputPath);
    });
  }

  async splitVideo(inputPath, outputDir, splitTime) {
    const info = await this.getVideoInfo(inputPath);
    const fileName = path.basename(inputPath, path.extname(inputPath));
    const ext = path.extname(inputPath);

    const part1Path = path.join(outputDir, `${fileName}_part1${ext}`);
    const part2Path = path.join(outputDir, `${fileName}_part2${ext}`);

    // Create first part (0 to splitTime)
    await this.trimVideo(inputPath, part1Path, 0, splitTime);

    // Create second part (splitTime to end)
    await this.trimVideo(inputPath, part2Path, splitTime, info.duration);

    return [part1Path, part2Path];
  }

  async mergeVideos(inputPaths, outputPath) {
    return new Promise((resolve, reject) => {
      const processId = Date.now().toString();

      let command = ffmpeg();

      // Add all input files
      inputPaths.forEach(inputPath => {
        command = command.input(inputPath);
      });

      command
        .on('start', (commandLine) => {
          console.log('FFmpeg merge command:', commandLine);
        })
        .on('progress', (progress) => {
          console.log('Merging: ' + progress.percent + '% done');
        })
        .on('end', () => {
          console.log('Merging finished');
          this.activeProcesses.delete(processId);
          resolve(outputPath);
        })
        .on('error', (err) => {
          console.error('Error during merging:', err);
          this.activeProcesses.delete(processId);
          reject(err);
        })
        .mergeToFile(outputPath);

      this.activeProcesses.set(processId, command);
    });
  }

  async extractAudio(inputPath, outputPath) {
    return new Promise((resolve, reject) => {
      const processId = Date.now().toString();

      const command = ffmpeg(inputPath)
        .noVideo()
        .audioCodec('mp3')
        .audioBitrate(128)
        .format('mp3')
        .on('start', (commandLine) => {
          console.log('FFmpeg audio extraction command:', commandLine);
        })
        .on('progress', (progress) => {
          console.log('Extracting audio: ' + progress.percent + '% done');
        })
        .on('end', () => {
          console.log('Audio extraction finished');
          this.activeProcesses.delete(processId);
          resolve(outputPath);
        })
        .on('error', (err) => {
          console.error('Error during audio extraction:', err);
          this.activeProcesses.delete(processId);
          reject(err);
        });

      this.activeProcesses.set(processId, command);
      command.save(outputPath);
    });
  }

  async generateThumbnails(inputPath, outputDir, count = 10) {
    const info = await this.getVideoInfo(inputPath);
    const interval = info.duration / count;
    const thumbnails = [];

    return new Promise((resolve, reject) => {
      const command = ffmpeg(inputPath)
        .screenshots({
          count: count,
          folder: outputDir,
          filename: 'thumb_%i.png',
          size: '160x90'
        })
        .on('end', () => {
          for (let i = 1; i <= count; i++) {
            thumbnails.push(path.join(outputDir, `thumb_${i}.png`));
          }
          resolve(thumbnails);
        })
        .on('error', reject);
    });
  }

  cancelProcess(processId) {
    const process = this.activeProcesses.get(processId);
    if (process) {
      process.kill('SIGKILL');
      this.activeProcesses.delete(processId);
      return true;
    }
    return false;
  }

  cancelAllProcesses() {
    this.activeProcesses.forEach((process, id) => {
      process.kill('SIGKILL');
    });
    this.activeProcesses.clear();
  }
}

module.exports = FFmpegHandler;