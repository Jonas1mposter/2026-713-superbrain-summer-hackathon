function stringifyErrorDetail(err) {
  if (!err) return '微信 API 未返回错误详情';
  if (typeof err === 'string') return err;
  if (err.errMsg) return err.errMsg;
  if (err.message) return err.message;
  try {
    return JSON.stringify(err);
  } catch (jsonErr) {
    return String(err);
  }
}

function formatError(source, err) {
  return `${source}：${stringifyErrorDetail(err)}`;
}

function formatCloudError(source, error) {
  if (!error) return `${source}：云函数未返回错误详情`;
  if (typeof error === 'string') return `${source}：${error}`;
  const parts = [];
  if (error.code) parts.push(`错误码 ${error.code}`);
  if (error.message) parts.push(error.message);
  if (error.requestId) parts.push(`RequestId ${error.requestId}`);
  return `${source}：${parts.join('；') || stringifyErrorDetail(error)}`;
}

function getCloudReadyError() {
  const app = typeof getApp === 'function' ? getApp() : null;
  if (!wx.cloud) return '云开发不可用：当前基础库不支持 wx.cloud';
  if (app && app.globalData && app.globalData.cloudError) return app.globalData.cloudError;
  return '';
}

Page({
  data: {
    status: '等待开始',
    subtitleText: '',
    manualSubtitle: '',
    fontSize: 32,
  },

  onLoad() {
    this.recorder = wx.getRecorderManager ? wx.getRecorderManager() : null;
    this.recording = false;
    if (!this.recorder) {
      this.setData({ status: '当前设备不支持录音' });
      return;
    }

    this.recorder.onStop((res) => {
      this.recording = false;
      if (res && res.tempFilePath) {
        this.transcribeAudio(res.tempFilePath, 'wav');
      }
    });

    this.recorder.onError((err) => {
      this.recording = false;
      this.failWithFeedback(formatError('录音失败', err));
    });
  },

  startRecord() {
    if (!this.recorder) {
      this.failWithFeedback('录音失败：当前设备或基础库不支持 wx.getRecorderManager');
      return;
    }
    this.setData({ status: '正在收音...' });
    this.recording = true;
    this.recorder.start({
      duration: 60000,
      sampleRate: 16000,
      numberOfChannels: 1,
      encodeBitRate: 96000,
      format: 'wav',
    });
  },

  stopRecord() {
    if (this.recorder && this.recording) {
      this.recorder.stop();
      this.setData({ status: '正在生成字幕...' });
    }
  },

  transcribeAudio(tempFilePath, format) {
    const cloudError = getCloudReadyError();
    if (cloudError) {
      this.failWithFeedback(cloudError);
      return;
    }

    const cloudPath = `subtitles/${Date.now()}-${Math.floor(Math.random() * 100000)}.${format || 'wav'}`;
    wx.cloud.uploadFile({
      cloudPath,
      filePath: tempFilePath,
      success: (uploadRes) => {
        wx.cloud.callFunction({
          name: 'visionAi',
          data: {
            action: 'asr',
            fileID: uploadRes.fileID,
            format: format || 'wav',
          },
          success: (res) => {
            const result = res.result || {};
            if (result.error) {
              this.failWithFeedback(formatCloudError('字幕 ASR 云函数失败', result.error));
              return;
            }
            if (!result.text) {
              this.failWithFeedback('字幕 ASR 已返回但未识别到文字：百度语音识别返回空结果');
              return;
            }
            this.setData({
              subtitleText: result.text,
              status: '字幕已更新',
            });
          },
          fail: (err) => this.failWithFeedback(formatError('调用字幕 ASR 云函数失败', err)),
        });
      },
      fail: (err) => this.failWithFeedback(formatError('上传字幕音频到云存储失败', err)),
    });
  },

  setFontSmall() {
    this.setData({ fontSize: 28 });
  },

  setFontMedium() {
    this.setData({ fontSize: 32 });
  },

  setFontLarge() {
    this.setData({ fontSize: 40 });
  },

  onManualSubtitleInput(e) {
    this.setData({ manualSubtitle: e.detail.value });
  },

  useManualSubtitle() {
    const text = (this.data.manualSubtitle || '').trim();
    if (!text) {
      this.failWithFeedback('手动字幕失败：输入内容为空');
      return;
    }
    this.setData({
      subtitleText: text,
      status: '已使用手动字幕',
    });
  },

  saveSubtitleImage() {
    wx.authorize({
      scope: 'scope.writePhotosAlbum',
      success: () => this.drawSubtitleImage(),
      fail: (err) => {
        const detail = formatError('相册写入授权失败', err);
        wx.getSetting({
          success: (setting) => {
            if (setting.authSetting && setting.authSetting['scope.writePhotosAlbum'] === false) {
              wx.showModal({
                title: '需要相册权限',
                content: '保存字幕图片需要开启相册权限，请到设置中允许访问相册。',
                confirmText: '去设置',
                success: (modalRes) => {
                  if (modalRes.confirm) {
                    wx.openSetting({
                      fail: (openErr) => this.failWithFeedback(formatError('打开权限设置失败', openErr)),
                    });
                  } else {
                    this.failWithFeedback(detail);
                  }
                },
                fail: (modalErr) => this.failWithFeedback(formatError('权限提示失败', modalErr)),
              });
              return;
            }
            this.failWithFeedback(detail);
          },
          fail: () => this.failWithFeedback(detail),
        });
      },
    });
  },

  drawSubtitleImage() {
    const text = this.data.subtitleText || '暂无字幕';
    const canvasId = 'subtitleCanvas';
    this.setData({ status: '正在生成图片...' });
    const ctx = wx.createCanvasContext(canvasId, this);
    const width = 700;
    const height = 900;

    ctx.setFillStyle('#000000');
    ctx.fillRect(0, 0, width, height);
    ctx.setFillStyle('#ffffff');
    ctx.setFontSize(36);
    ctx.fillText('无碍通字幕', 40, 70);
    ctx.setFontSize(this.data.fontSize);
    this.drawWrappedText(ctx, text, 40, 140, 620, 52);
    ctx.draw(false, () => {
      wx.canvasToTempFilePath(
        {
          canvasId,
          width,
          height,
          destWidth: width * 2,
          destHeight: height * 2,
          success: (res) => {
            wx.saveImageToPhotosAlbum({
              filePath: res.tempFilePath,
              success: () => {
                wx.showToast({ title: '已保存', icon: 'success' });
                this.setData({ status: '字幕图片已保存' });
              },
              fail: (err) => this.failWithFeedback(formatError('保存图片到相册失败', err)),
            });
          },
          fail: (err) => this.failWithFeedback(formatError('画布导出图片失败', err)),
        },
        this
      );
    });
  },

  drawWrappedText(ctx, text, x, y, maxWidth, lineHeight) {
    const chars = String(text).split('');
    let line = '';
    let currentY = y;
    for (let i = 0; i < chars.length; i += 1) {
      const testLine = line + chars[i];
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && line) {
        ctx.fillText(line, x, currentY);
        line = chars[i];
        currentY += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) {
      ctx.fillText(line, x, currentY);
    }
  },

  failWithFeedback(message) {
    this.setData({ status: message });
    wx.showToast({ title: message, icon: 'none' });
  },
});
