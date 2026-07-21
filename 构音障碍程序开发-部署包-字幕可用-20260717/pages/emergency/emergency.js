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

Page({
  data: {
    status: '等待求助',
    contactPhone: '',
    locationText: '未获取',
    helpText: '我需要帮助',
  },

  onLoad() {
    this.autoStarted = false;
    this.audio = null;
    const phone = wx.getStorageSync('emergencyContactPhone') || '';
    this.setData({ contactPhone: phone });
  },

  onUnload() {
    if (this.audio) {
      this.audio.stop();
      this.audio.destroy();
      this.audio = null;
    }
  },

  onShow() {
    if (!this.autoStarted) {
      this.autoStarted = true;
      if (this.data.contactPhone) {
        this.runEmergency();
      } else {
        this.setData({ status: '请先保存紧急联系人手机号' });
      }
    }
  },

  onContactInput(e) {
    this.setData({ contactPhone: e.detail.value });
  },

  saveContact() {
    const phone = (this.data.contactPhone || '').trim();
    if (!phone) {
      this.failWithFeedback('保存联系人失败：手机号为空');
      return;
    }
    wx.setStorageSync('emergencyContactPhone', phone);
    this.setData({ status: '已保存紧急联系人手机号' });
    this.speak('已保存紧急联系人');
  },

  runEmergency() {
    const phone = (this.data.contactPhone || wx.getStorageSync('emergencyContactPhone') || '').trim();
    if (!phone) {
      this.failWithFeedback('紧急求助失败：未设置紧急联系人手机号');
      return;
    }

    this.setData({ status: '正在获取位置...' });

    wx.getLocation({
      type: 'gcj02',
      success: (loc) => {
        const url = `https://apis.map.qq.com/uri/v1/marker?marker=coord:${loc.latitude},${loc.longitude};title=我需要帮助`;
        const helpText = `我需要帮助 ${url}`;
        this.setData({
          status: '已生成求助内容',
          locationText: `${loc.latitude}, ${loc.longitude}`,
          helpText,
        });

        wx.setClipboardData({
          data: `${phone}\n${helpText}`,
          success: () => {
            wx.showToast({ title: '已复制', icon: 'success' });
            this.setData({ status: '已生成求助内容并复制到剪贴板；微信小程序没有官方短信发送接口，未自动发送短信' });
            this.speak('已生成求助内容');
          },
          fail: (err) => this.failWithFeedback(formatError('复制求助内容失败', err)),
        });
      },
      fail: (err) => this.failWithFeedback(formatError('获取当前位置失败', err)),
    });
  },

  copyHelpText() {
    const phone = (this.data.contactPhone || wx.getStorageSync('emergencyContactPhone') || '').trim();
    if (!phone) {
      this.failWithFeedback('复制求助内容失败：未设置紧急联系人手机号');
      return;
    }
    wx.setClipboardData({
      data: `${phone}\n${this.data.helpText}`,
      success: () => wx.showToast({ title: '已复制', icon: 'success' }),
      fail: (err) => this.failWithFeedback(formatError('复制求助内容失败', err)),
    });
  },

  callContact() {
    const phone = (this.data.contactPhone || wx.getStorageSync('emergencyContactPhone') || '').trim();
    if (!phone) {
      this.failWithFeedback('拨打电话失败：未设置紧急联系人手机号');
      return;
    }
    wx.makePhoneCall({
      phoneNumber: phone,
      fail: (err) => this.failWithFeedback(formatError('拨打电话失败', err)),
    });
  },

  speak(text) {
    if (!text) {
      return;
    }
    if (!wx.cloud) {
      this.failWithFeedback('云开发不可用：无法调用语音合成云函数');
      return;
    }
    wx.cloud.callFunction({
      name: 'visionAi',
      data: {
        action: 'tts',
        text,
      },
      success: (res) => {
        const result = res.result || {};
        if (result.error || !result.audioBase64) {
          this.failWithFeedback(formatError('语音合成失败', result.error || '云函数未返回音频'));
          return;
        }
        const filePath = `${wx.env.USER_DATA_PATH}/emergency-tts-${Date.now()}.mp3`;
        wx.getFileSystemManager().writeFile({
          filePath,
          data: result.audioBase64,
          encoding: 'base64',
          success: () => {
            if (this.audio) {
              this.audio.stop();
              this.audio.destroy();
            }
            const audio = wx.createInnerAudioContext();
            audio.autoplay = true;
            audio.src = filePath;
            audio.onError((err) => {
              this.audio = null;
              this.failWithFeedback(formatError('播放语音失败', err));
            });
            audio.onEnded(() => {
              audio.destroy();
              if (this.audio === audio) this.audio = null;
            });
            this.audio = audio;
          },
          fail: (err) => this.failWithFeedback(formatError('写入语音文件失败', err)),
        });
      },
      fail: (err) => this.failWithFeedback(formatError('调用语音合成云函数失败', err)),
    });
  },

  failWithFeedback(message) {
    this.setData({ status: message });
    wx.showToast({ title: message, icon: 'none' });
  },
});
