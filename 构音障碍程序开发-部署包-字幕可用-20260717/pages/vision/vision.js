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
    recognizedText: '',
    ocrStatus: '等待拍照或选图',
    speechStatus: '等待朗读',
    lastImagePath: '',
  },

  onLoad() {
    this.audio = null;
  },

  onUnload() {
    if (this.audio) {
      this.audio.stop();
      this.audio.destroy();
      this.audio = null;
    }
  },

  chooseFromCamera() {
    this.pickImage(['camera']);
  },

  chooseFromAlbum() {
    this.pickImage(['album']);
  },

  pickImage(sourceType) {
    wx.chooseImage({
      count: 1,
      sizeType: ['original', 'compressed'],
      sourceType,
      success: (res) => {
        const filePath = res.tempFilePaths && res.tempFilePaths[0];
        if (!filePath) {
          this.fail('选择图片失败：微信未返回图片路径');
          return;
        }
        this.setData({ lastImagePath: filePath });
        this.uploadAndRecognize(filePath);
      },
      fail: (err) => this.fail(formatError('选择图片失败', err)),
    });
  },

  uploadAndRecognize(filePath) {
    const cloudError = getCloudReadyError();
    if (cloudError) {
      this.fail(cloudError, 'speech');
      return;
    }

    wx.getFileSystemManager().getFileInfo({
      filePath,
      success: (info) => {
        if (info.size > 2 * 1024 * 1024) {
          this.fail(`图片大小超过 2MB：当前 ${(info.size / 1024 / 1024).toFixed(2)}MB`);
          return;
        }

        this.setData({ ocrStatus: '正在上传图片...' });
        const cloudPath = `ocr/${Date.now()}-${Math.floor(Math.random() * 100000)}.jpg`;
        wx.cloud.uploadFile({
          cloudPath,
          filePath,
          success: (uploadRes) => {
            this.setData({ ocrStatus: '正在识别文字...' });
            wx.cloud.callFunction({
              name: 'visionAi',
              data: {
                action: 'ocr',
                fileID: uploadRes.fileID,
              },
              success: (res) => {
                const result = res.result || {};
                if (result.error) {
                  this.fail(formatCloudError('OCR 云函数失败', result.error));
                  return;
                }
                const text = (result.text || '').trim();
                if (!text) {
                  this.fail('OCR 已返回但未识别到文字');
                  return;
                }
                this.setData({
                  recognizedText: text,
                  ocrStatus: '识别完成',
                });
                this.readText(text);
              },
              fail: (err) => this.fail(formatError('调用 OCR 云函数失败', err)),
            });
          },
          fail: (err) => this.fail(formatError('上传图片到云存储失败', err)),
        });
      },
      fail: (err) => this.fail(formatError('读取图片信息失败', err)),
    });
  },

  readText(text) {
    const content = String(text || '').trim();
    if (!content) {
      this.setData({ speechStatus: '朗读失败：文本为空' });
      return;
    }

    const cloudError = getCloudReadyError();
    if (cloudError) {
      this.fail(cloudError);
      return;
    }

    this.speechQueue = this.splitTextForSpeech(content);
    this.speechIndex = 0;
    this.setData({ speechStatus: `正在生成语音... 1/${this.speechQueue.length}` });
    this.requestNextSpeechChunk();
  },

  splitTextForSpeech(text) {
    const chunks = [];
    const maxChars = 240;
    for (let start = 0; start < text.length; start += maxChars) {
      chunks.push(text.slice(start, start + maxChars));
    }
    return chunks;
  },

  requestNextSpeechChunk() {
    if (this.speechIndex >= this.speechQueue.length) {
      this.setData({ speechStatus: '朗读完成' });
      return;
    }

    const chunk = this.speechQueue[this.speechIndex];
    const progress = `${this.speechIndex + 1}/${this.speechQueue.length}`;
    this.setData({ speechStatus: `正在生成语音... ${progress}` });
    wx.cloud.callFunction({
      name: 'visionAi',
      data: {
        action: 'tts',
        text: chunk,
      },
      success: (res) => {
        const result = res.result || {};
        if (result.error) {
          this.fail(formatCloudError('TTS 云函数失败', result.error), 'speech');
          return;
        }
        if (!result.audioBase64) {
          this.fail('TTS 已返回但没有音频数据', 'speech');
          return;
        }
        this.playAudio(result.audioBase64);
      },
      fail: (err) => this.fail(formatError('调用 TTS 云函数失败', err), 'speech'),
    });
  },

  playAudio(audioBase64) {
    const filePath = `${wx.env.USER_DATA_PATH}/vision-tts-${Date.now()}.mp3`;
    wx.getFileSystemManager().writeFile({
      filePath,
      data: audioBase64,
      encoding: 'base64',
      success: () => {
        if (this.audio) {
          this.audio.stop();
          this.audio.destroy();
        }
        const audio = wx.createInnerAudioContext();
        audio.autoplay = true;
        audio.src = filePath;
        audio.onError((err) => this.fail(formatError('播放语音失败', err), 'speech'));
        audio.onEnded(() => {
          audio.destroy();
          this.audio = null;
          this.speechIndex += 1;
          this.requestNextSpeechChunk();
        });
        this.audio = audio;
        this.setData({ speechStatus: `正在朗读... ${this.speechIndex + 1}/${this.speechQueue.length}` });
      },
      fail: (err) => this.fail(formatError('写入语音文件失败', err), 'speech'),
    });
  },

  fail(message, target) {
    const updates = {};
    if (!target || target === 'ocr') updates.ocrStatus = message;
    if (!target || target === 'speech') updates.speechStatus = message;
    this.setData(updates);
    wx.showToast({ title: message, icon: 'none' });
  },
});
