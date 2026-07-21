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
    sharing: false,
    status: '等待开始共享',
    expiresText: '共享有效期：未开始',
    lastLocationText: '最近位置：未获取',
    qrImagePath: '',
  },

  onLoad() {
    this.shareId = wx.getStorageSync('permanentLocationShareId') || '';
    this.pendingNewShare = false;
    const qrImagePath = wx.getStorageSync('permanentLocationQrPath') || '';
    if (this.shareId) {
      this.setData({
        sharing: true,
        status: '永久位置共享已绑定，正在恢复定位',
        expiresText: '永久共享，直到你主动停止',
        qrImagePath,
      });
      this.startTracking();
    }
  },

  onUnload() {},

  startShare() {
    const cloudError = getCloudReadyError();
    if (cloudError) {
      this.fail(cloudError);
      return;
    }

    if (this.shareId) {
      this.setData({ sharing: true, status: '正在恢复永久位置共享...' });
      this.startTracking();
      return;
    }

    this.setData({ status: '正在创建永久共享授权...' });
    wx.cloud.callFunction({
      name: 'visionAi',
      data: { action: 'createLocationShare' },
      success: (res) => {
        const result = res.result || {};
        if (result.error) {
          this.fail(formatCloudError('创建位置共享失败', result.error));
          return;
        }
        if (!result.shareId || !result.qrBase64 || result.permanent !== true) {
          this.fail('创建位置共享失败：云函数返回数据不完整');
          return;
        }
        this.shareId = result.shareId;
        this.pendingNewShare = true;
        this.writeQrImage(result.qrBase64, () => {
          wx.setStorageSync('permanentLocationShareId', this.shareId);
          this.setData({
            sharing: true,
            status: '正在启动后台定位，请允许位置权限',
            expiresText: '永久共享，直到你主动停止',
          });
          this.startTracking();
        });
      },
      fail: (err) => this.fail(formatError('调用位置共享云函数失败', err)),
    });
  },

  writeQrImage(qrBase64, callback) {
    const filePath = `${wx.env.USER_DATA_PATH}/location-share-${Date.now()}.png`;
    wx.getFileSystemManager().writeFile({
      filePath,
      data: qrBase64,
      encoding: 'base64',
      success: () => {
        this.setData({ qrImagePath: filePath });
        wx.setStorageSync('permanentLocationQrPath', filePath);
        callback();
      },
      fail: (err) => this.fail(formatError('写入共享二维码失败', err)),
    });
  },

  startTracking() {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (!app || !app.startLocationTracking) {
      this.fail('后台定位不可用：应用未提供位置共享服务');
      return;
    }
    app.startLocationTracking(this.shareId, {
      onStarted: () => this.setData({ status: '永久位置共享中，家人无需重复扫码' }),
      onUpdated: (location, timestamp) => this.setData({
        lastLocationText: `最近位置：${this.formatTime(timestamp)}，精度约 ${Math.round(location.accuracy || 0)} 米`,
        status: '永久位置共享中',
      }),
      onError: (err) => {
        this.setData({ sharing: false });
        if (this.pendingNewShare) {
          this.pendingNewShare = false;
          this.revokeShareAfterTrackingFailure();
        }
        this.fail(formatError('启动后台定位失败', err));
      },
    });
  },

  revokeShareAfterTrackingFailure() {
    if (!this.shareId) return;
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.stopLocationTracking) app.stopLocationTracking();
    wx.cloud.callFunction({
      name: 'visionAi',
      data: { action: 'stopLocationShare', shareId: this.shareId },
      success: (res) => {
        if (res.result && res.result.error) console.error('revoke location share failed', res.result.error);
        this.shareId = '';
      },
      fail: (err) => console.error('revoke location share call failed', err),
    });
  },

  stopTracking() {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.stopLocationTracking) app.stopLocationTracking();
  },

  stopShare() {
    if (!this.shareId) {
      this.stopTracking();
      this.setData({ sharing: false, status: '位置共享尚未开始' });
      return;
    }
    wx.cloud.callFunction({
      name: 'visionAi',
      data: { action: 'stopLocationShare', shareId: this.shareId },
      success: (res) => {
        const result = res.result || {};
        if (result.error) {
          this.fail(formatCloudError('停止位置共享失败', result.error));
          return;
        }
        this.stopTracking();
        this.shareId = '';
        this.setData({ sharing: false, status: '永久位置共享已停止', qrImagePath: '' });
      },
      fail: (err) => this.fail(formatError('调用停止共享云函数失败', err)),
    });
  },

  formatTime(timestamp) {
    const date = new Date(timestamp);
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  },

  fail(message) {
    this.setData({ status: message });
    wx.showToast({ title: message, icon: 'none' });
  },
});
