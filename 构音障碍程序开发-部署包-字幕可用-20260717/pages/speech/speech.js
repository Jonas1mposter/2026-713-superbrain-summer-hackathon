const settingsStore = require('../../utils/settings-store');
const asrConfig = require('../../utils/asr-config');

Page({
  data: {
    demoMode: true,
    highContrast: false,
    fontClass: 'font-large',
    recording: false,
    statusText: '',
    partialText: '',
  },

  onLoad(options) {
    this.destroyed = false;
    this.recorderStarted = false;
    this.recorderSocketTask = null;
    this.demoText = options && options.demoText ? decodeURIComponent(options.demoText) : '';
    const settings = settingsStore.getSettings();
    this.setData({
      demoMode: asrConfig.demoMode && settings.demoMode !== false,
      highContrast: settings.highContrast === true,
      fontClass: `font-${settings.fontSize || 'large'}`,
    });
    this.recorder = wx.getRecorderManager ? wx.getRecorderManager() : null;
    if (this.recorder) {
      this.recorder.onError((error) => {
        if (this.destroyed) return;
        this.recorderStarted = false;
        this.recorderSocketTask = null;
        this.handleRecorderError(error);
      });
      this.recorder.onFrameRecorded((event) => {
        if (!this.socketOpen || !event.frameBuffer || (!this.data.recording && !this.stopRequested)) return;
        const socketTask = this.recorderSocketTask;
        if (socketTask && socketTask === this.socketTask) {
          socketTask.send({ data: event.frameBuffer });
        }
      });
      this.recorder.onStop(() => {
        const socketTask = this.recorderSocketTask;
        this.recorderStarted = false;
        this.recorderSocketTask = null;
        if (!this.socketOpen || !socketTask || socketTask !== this.socketTask) return;
        socketTask.send({ data: JSON.stringify({ type: 'stop' }) });
      });
    }
  },

  onUnload() {
    this.destroyed = true;
    this.stopDemoRealtime();
    if (this.demoResultTimer) clearTimeout(this.demoResultTimer);
    this.stopRecorderSafely();
    this.closeRealtimeConnection();
  },

  toggleRecording() {
    if (this.data.recording) {
      this.stopRecording();
    } else {
      this.startRecording();
    }
  },

  startRecording() {
    if (this.recorderStarted) {
      this.stopRecorderSafely();
      wx.showToast({ title: '正在释放麦克风，请稍后再试', icon: 'none' });
      return;
    }
    this.connectionCancelled = false;
    this.stopRequested = false;
    this.setData({
      recording: true,
      statusText: '正在实时识别',
      partialText: '正在识别…',
    });
    if (this.data.demoMode) this.startDemoRealtime();
    else {
      this.ensureRecordPermission().then((granted) => {
        if (this.destroyed || !this.data.recording) return;
        if (granted) this.connectRealtimeAsr();
        else this.cancelRecording();
      });
    }
  },

  ensureRecordPermission() {
    return new Promise((resolve) => {
      if (!this.recorder) {
        wx.showToast({ title: '当前设备不支持录音', icon: 'none' });
        resolve(false);
        return;
      }
      if (!wx.getSetting || !wx.authorize) {
        resolve(true);
        return;
      }
      wx.getSetting({
        success: (settings) => {
          const auth = settings && settings.authSetting ? settings.authSetting['scope.record'] : undefined;
          if (auth === true) {
            resolve(true);
            return;
          }
          if (auth === false) {
            this.promptRecordPermission();
            resolve(false);
            return;
          }
          wx.authorize({
            scope: 'scope.record',
            success: () => resolve(true),
            fail: () => {
              this.promptRecordPermission();
              resolve(false);
            },
          });
        },
        fail: () => resolve(true),
      });
    });
  },

  promptRecordPermission() {
    wx.showModal({
      title: '需要麦克风权限',
      content: '实时字幕需要使用麦克风。请在设置中打开麦克风权限后，再点击“开始表达”。',
      confirmText: '去设置',
      cancelText: '暂不',
      success: (result) => {
        if (!result.confirm || !wx.openSetting) return;
        wx.openSetting({});
      },
    });
  },

  cancelRecording() {
    this.stopDemoRealtime();
    this.connectionCancelled = true;
    this.stopRequested = true;
    this.stopRecorderSafely();
    this.setData({ recording: false, statusText: '' });
    this.closeRealtimeConnection();
  },

  stopRecorderSafely() {
    if (!this.recorder || !this.recorderStarted) return false;
    this.stopRequested = true;
    try {
      this.recorder.stop();
    } catch (error) {
      this.recorderStarted = false;
      this.recorderSocketTask = null;
      return false;
    }
    return true;
  },

  handleRecorderError(error) {
    const detail = error && error.errMsg ? String(error.errMsg) : '';
    this.cancelRecording();
    const normalized = detail.toLowerCase();
    const permissionError = normalized.indexOf('auth deny') >= 0 ||
      normalized.indexOf('authorize') >= 0 ||
      normalized.indexOf('permission') >= 0 ||
      normalized.indexOf('microphone') >= 0 ||
      normalized.indexOf('not permitted') >= 0 ||
      normalized.indexOf('denied') >= 0;
    if (permissionError) {
      this.promptRecordPermission();
      return;
    }
    wx.showToast({
      title: detail ? `录音启动失败：${detail.replace(/^startRecord:fail:?\s*/i, '')}` : '录音启动失败，请稍后重试',
      icon: 'none',
    });
  },

  stopRecording() {
    this.stopDemoRealtime();
    if (!this.data.demoMode) {
      this.stopRequested = true;
      this.setData({ recording: false, statusText: '' });
      if (this.stopRecorderSafely()) {
        return;
      }
      this.connectionCancelled = true;
      this.closeRealtimeConnection();
      return;
    }
    this.setData({ recording: false, statusText: '' });
    this.demoResultTimer = setTimeout(() => this.showDemoResult(), 450);
  },

  startDemoRealtime() {
    if (!this.data.demoMode) return;
    this.stopDemoRealtime();
    const text = this.demoText || '我要喝水';
    const segments = [];
    for (let index = 1; index <= text.length; index += 1) {
      segments.push(text.slice(0, index));
    }
    let index = 0;
    this.demoPartialTimer = setInterval(() => {
      if (!this.data.recording) return;
      index = Math.min(index + 1, segments.length - 1);
      this.updateRealtimeText(segments[index]);
    }, 360);
  },

  stopDemoRealtime() {
    if (!this.demoPartialTimer) return;
    clearInterval(this.demoPartialTimer);
    this.demoPartialTimer = null;
  },

  connectRealtimeAsr() {
    if (!this.recorder) {
      this.failRealtime('当前设备不支持录音');
      return;
    }
    const platform = wx.getSystemInfoSync ? wx.getSystemInfoSync().platform : 'devtools';
    const gatewayUrl = platform === 'devtools' ? asrConfig.devtoolsGatewayUrl : asrConfig.deviceGatewayUrl;
    if (!gatewayUrl) {
      this.failRealtime(platform === 'devtools' ? '开发者工具 ASR 网关未配置' : '真机需要配置公网 WSS 网关地址');
      return;
    }
    this.socketOpen = false;
    this.stopRequested = false;
    const socketTask = wx.connectSocket({ url: gatewayUrl, timeout: 10000 });
    this.socketTask = socketTask;
    socketTask.onOpen(() => {
      if (this.socketTask !== socketTask || this.destroyed || this.connectionCancelled || this.stopRequested) {
        socketTask.close();
        return;
      }
      this.socketOpen = true;
      this.recorderSocketTask = socketTask;
      socketTask.send({
        data: JSON.stringify({ type: 'start', token: asrConfig.gatewayToken }),
      });
      try {
        this.recorderStarted = true;
        this.recorder.start({
          duration: 60000,
          sampleRate: 16000,
          numberOfChannels: 1,
          frameSize: 4,
          format: 'PCM',
        });
      } catch (error) {
        this.recorderStarted = false;
        this.recorderSocketTask = null;
        this.handleRecorderError(error);
      }
    });
    socketTask.onMessage((event) => {
      if (this.socketTask !== socketTask) return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        return;
      }
      if (message.type === 'partial' || message.type === 'final') {
        this.updateRealtimeText(message.text);
      }
      if (message.type === 'error') this.failRealtime(message.message || 'ASR 服务返回错误');
      if (message.type === 'final' && this.stopRequested) this.closeRealtimeConnection();
      if (message.type === 'closed' && !this.stopRequested && !this.connectionCancelled) {
        this.failRealtime('实时 ASR 连接已断开');
      }
    });
    socketTask.onError((error) => {
      if (this.socketTask !== socketTask) return;
      const detail = error && error.errMsg ? `：${error.errMsg}` : '';
      this.failRealtime(`ASR 网关连接失败${detail}`);
    });
    socketTask.onClose(() => {
      if (this.socketTask !== socketTask) return;
      this.socketOpen = false;
      this.socketTask = null;
    });
  },

  failRealtime(message) {
    this.stopDemoRealtime();
    this.connectionCancelled = true;
    this.stopRecorderSafely();
    this.setData({ recording: false, statusText: '' });
    this.closeRealtimeConnection();
    wx.showToast({ title: message, icon: 'none' });
  },

  closeRealtimeConnection() {
    this.socketOpen = false;
    if (this.socketTask) {
      this.socketTask.close();
      this.socketTask = null;
    }
  },

  updateRealtimeText(text) {
    const value = String(text || '').trim();
    if (!value) return;
    this.setData({ partialText: value, statusText: this.data.recording ? '正在实时识别' : '' });
  },

  showDemoResult() {
    const rawText = this.demoText || '我要喝水';
    this.setData({ partialText: rawText, statusText: '' });
  },

  clearAll() {
    this.stopDemoRealtime();
    if (this.demoResultTimer) clearTimeout(this.demoResultTimer);
    this.setData({
      recording: false,
      statusText: '',
      partialText: '',
    });
  },
});
