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

Page({
  data: {
    shareId: '',
    status: '等待扫描共享二维码',
    expiresText: '共享有效期：未获取',
    locationText: '当前位置：未获取',
    updatedText: '更新时间：未获取',
    location: null,
  },

  onLoad(options) {
    this.refreshTimer = null;
    const shareId = this.extractShareId(options || {}) || wx.getStorageSync('boundLocationShareId') || '';
    if (shareId) {
      this.setData({ shareId, status: '正在验证共享授权...' });
      if (this.extractShareId(options || {})) this.bindShare(shareId);
      else this.loadShare();
    }
  },

  onUnload() {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
  },

  extractShareId(options) {
    if (options.shareId) return String(options.shareId);
    if (options.scene) return decodeURIComponent(String(options.scene));
    return '';
  },

  scanShareCode() {
    wx.scanCode({
      onlyFromCamera: true,
      scanType: ['qrCode'],
      success: (res) => {
        const shareId = this.extractShareIdFromScan(res || {});
        if (!shareId) {
          this.fail('扫描失败：二维码中没有位置共享授权码');
          return;
        }
        this.setData({ shareId, status: '正在验证共享授权...' });
        this.bindShare(shareId);
      },
      fail: (err) => this.fail(formatError('扫描共享二维码失败', err)),
    });
  },

  extractShareIdFromScan(result) {
    if (result.path) {
      const query = result.path.split('?')[1] || '';
      const scene = query.split('&').find((item) => item.indexOf('scene=') === 0);
      if (scene) return decodeURIComponent(scene.slice(6));
      const share = query.split('&').find((item) => item.indexOf('shareId=') === 0);
      if (share) return decodeURIComponent(share.slice(8));
    }
    const raw = String(result.result || '').trim();
    if (raw && raw.indexOf('shareId=') >= 0) {
      return decodeURIComponent(raw.split('shareId=')[1].split('&')[0]);
    }
    return '';
  },

  loadShare() {
    if (!this.data.shareId) {
      this.setData({ status: '请先扫描位置共享二维码' });
      return;
    }
    wx.cloud.callFunction({
      name: 'visionAi',
      data: { action: 'getLocationShare', shareId: this.data.shareId },
      success: (res) => {
        const result = res.result || {};
        if (result.error) {
          this.fail(formatCloudError('读取家人位置失败', result.error));
          if (this.refreshTimer) clearInterval(this.refreshTimer);
          return;
        }
        const share = result.share;
        if (!share || share.latitude === null || share.longitude === null || share.updatedAt === null) {
          this.fail('读取家人位置失败：共享端尚未上传有效位置');
          return;
        }
        this.setData({
          status: '位置已更新',
          expiresText: share.permanent ? '永久共享，直到共享端主动停止' : `共享有效期至：${this.formatTime(share.expiresAt)}`,
          locationText: `当前位置：${share.latitude.toFixed(6)}, ${share.longitude.toFixed(6)}`,
          updatedText: `更新时间：${this.formatTime(share.updatedAt)}，精度约 ${Math.round(share.accuracy || 0)} 米`,
          location: share,
        });
        if (!this.refreshTimer) this.refreshTimer = setInterval(() => this.loadShare(), 60 * 1000);
      },
      fail: (err) => this.fail(formatError('调用位置查询云函数失败', err)),
    });
  },

  bindShare(shareId) {
    wx.cloud.callFunction({
      name: 'visionAi',
      data: { action: 'bindLocationShare', shareId },
      success: (res) => {
        const result = res.result || {};
        if (result.error) {
          this.fail(formatCloudError('绑定家人位置失败', result.error));
          return;
        }
        wx.setStorageSync('boundLocationShareId', shareId);
        this.setData({ status: '绑定成功，正在读取家人位置...' });
        this.loadShare();
      },
      fail: (err) => this.fail(formatError('调用位置绑定云函数失败', err)),
    });
  },

  openLocation() {
    if (!this.data.location) {
      this.fail('打开地图失败：当前没有有效位置');
      return;
    }
    wx.openLocation({
      latitude: this.data.location.latitude,
      longitude: this.data.location.longitude,
      name: '家人当前位置',
      address: '位置共享点',
      scale: 18,
      fail: (err) => this.fail(formatError('打开地图失败', err)),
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
