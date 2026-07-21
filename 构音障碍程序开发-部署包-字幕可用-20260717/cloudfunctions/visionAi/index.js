const cloud = require('wx-server-sdk');
const AipOcr = require('baidu-aip-sdk').ocr;
const AipSpeech = require('baidu-aip-sdk').speech;
const crypto = require('crypto');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const locationShares = db.collection('location_shares');

function getOcrConfig() {
  const appId = process.env.BAIDU_OCR_APP_ID;
  const apiKey = process.env.BAIDU_OCR_API_KEY;
  const secretKey = process.env.BAIDU_OCR_SECRET_KEY;
  if (!appId || !apiKey || !secretKey) {
    const err = new Error('百度 OCR 环境变量未配置：需要 BAIDU_OCR_APP_ID、BAIDU_OCR_API_KEY、BAIDU_OCR_SECRET_KEY');
    err.code = 'MISSING_BAIDU_OCR_ENV';
    throw err;
  }
  return { appId, apiKey, secretKey };
}

function getSpeechConfig() {
  const appId = process.env.BAIDU_TTS_APP_ID || process.env.BAIDU_OCR_APP_ID;
  const apiKey = process.env.BAIDU_TTS_API_KEY || process.env.BAIDU_OCR_API_KEY;
  const secretKey = process.env.BAIDU_TTS_SECRET_KEY || process.env.BAIDU_OCR_SECRET_KEY;
  if (!appId || !apiKey || !secretKey) {
    const err = new Error('百度 TTS 环境变量未配置：需要 BAIDU_TTS_APP_ID、BAIDU_TTS_API_KEY、BAIDU_TTS_SECRET_KEY，或复用 OCR 的三项变量');
    err.code = 'MISSING_BAIDU_TTS_ENV';
    throw err;
  }
  return { appId, apiKey, secretKey };
}

function createOcrClient() {
  const { appId, apiKey, secretKey } = getOcrConfig();
  return new AipOcr(appId, apiKey, secretKey);
}

function createSpeechClient() {
  const { appId, apiKey, secretKey } = getSpeechConfig();
  return new AipSpeech(appId, apiKey, secretKey);
}

async function downloadFileBase64(fileID) {
  const res = await cloud.downloadFile({ fileID });
  if (!res || !res.fileContent) {
    const err = new Error('云存储下载失败：未拿到 fileContent');
    err.code = 'DOWNLOAD_FAILED';
    throw err;
  }
  return res.fileContent.toString('base64');
}

async function downloadFileBuffer(fileID) {
  const res = await cloud.downloadFile({ fileID });
  if (!res || !res.fileContent) {
    const err = new Error('云存储下载失败：未拿到 fileContent');
    err.code = 'DOWNLOAD_FAILED';
    throw err;
  }
  return res.fileContent;
}

function normalizeText(result) {
  const detections = result && result.words_result;
  if (Array.isArray(detections) && detections.length) {
    return detections
      .map((item) => item && item.words)
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function parseSpeechResponse(response) {
  if (!response) return null;
  if (Buffer.isBuffer(response)) return response;
  if (response instanceof Uint8Array) return Buffer.from(response);
  const data = response.data || response;
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (data && data.type === 'Buffer' && Array.isArray(data.data)) {
    return Buffer.from(data.data);
  }
  return null;
}

function throwSpeechApiError(response) {
  if (!response || typeof response !== 'object' || Buffer.isBuffer(response)) return;
  if (response.err_no === undefined && response.err_msg === undefined) return;

  const err = new Error(
    `百度 TTS 接口错误：${response.err_detail || response.err_msg || '未提供错误信息'}`
  );
  err.code = `BAIDU_TTS_${response.err_no || 'UNKNOWN'}_${response.err_subcode || 'UNKNOWN'}`;
  err.requestId = response.tts_logid || response.sn || '';
  throw err;
}

function normalizeSpeechText(result) {
  if (!result || !Array.isArray(result.result)) return '';
  return result.result
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .join('');
}

function throwSpeechRecognitionError(response) {
  if (!response || typeof response !== 'object') return;
  if (response.err_no === undefined || response.err_no === 0) return;
  const err = new Error(`百度语音识别接口错误：${response.err_msg || '未提供错误信息'}`);
  err.code = `BAIDU_ASR_${response.err_no}`;
  err.requestId = response.sn || '';
  throw err;
}

function getOpenId() {
  const context = cloud.getWXContext();
  if (!context || !context.OPENID) {
    const err = new Error('位置共享需要微信登录身份');
    err.code = 'MISSING_OPENID';
    throw err;
  }
  return context.OPENID;
}

function createLocationShareId() {
  return crypto.randomBytes(16).toString('hex');
}

function getValidLocation(value, name, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    const err = new Error(`位置共享参数无效：${name}`);
    err.code = 'INVALID_LOCATION';
    throw err;
  }
  return number;
}

async function getActiveLocationShare(shareId) {
  if (!/^[a-f0-9]{32}$/.test(String(shareId || ''))) {
    const err = new Error('位置共享授权码格式无效');
    err.code = 'INVALID_SHARE_ID';
    throw err;
  }
  let result;
  try {
    result = await locationShares.doc(shareId).get();
  } catch (error) {
    const err = new Error('位置共享不存在或已被删除');
    err.code = 'SHARE_NOT_FOUND';
    throw err;
  }
  const share = result && result.data;
  if (!share) {
    const err = new Error('位置共享不存在或已被删除');
    err.code = 'SHARE_NOT_FOUND';
    throw err;
  }
  if (share.status !== 'active' || (share.expiresAt && Number(share.expiresAt) <= Date.now())) {
    const err = new Error('位置共享已停止或已过期');
    err.code = 'SHARE_EXPIRED';
    throw err;
  }
  return share;
}

async function createLocationShare() {
  const ownerOpenId = getOpenId();
  const shareId = createLocationShareId();
  const now = Date.now();
  const expiresAt = null;
  const qr = await cloud.openapi.wxacode.getUnlimited({
    scene: shareId,
    page: 'pages/location-view/location-view',
    // The local preview is a development build; release builds should switch
    // envVersion to release and restore checkPath=true before publishing.
    checkPath: false,
    envVersion: 'develop',
    width: 520,
  });
  if (!qr || !qr.buffer) {
    const err = new Error('生成位置共享二维码失败：微信未返回二维码图片');
    err.code = 'WXACODE_EMPTY';
    throw err;
  }
  const shareData = {
    shareId,
    ownerOpenId,
      status: 'active',
      permanent: true,
      createdAt: now,
      expiresAt,
      viewerOpenIds: [],
    latitude: null,
    longitude: null,
    accuracy: null,
    updatedAt: null,
  };
  try {
    await locationShares.doc(shareId).set({ data: shareData });
  } catch (error) {
    const message = String(error && (error.errMsg || error.message) || '');
    if (message.indexOf('collection not exists') < 0 && message.indexOf('-502005') < 0) throw error;
    await db.createCollection('location_shares');
    await locationShares.doc(shareId).set({ data: shareData });
  }
  return {
    shareId,
    expiresAt,
    permanent: true,
    qrBase64: qr.buffer.toString('base64'),
  };
}

async function bindLocationShare(event) {
  const viewerOpenId = getOpenId();
  const share = await getActiveLocationShare(event.shareId);
  if (share.ownerOpenId === viewerOpenId) return { bound: true, owner: true };
  const viewerOpenIds = Array.isArray(share.viewerOpenIds) ? share.viewerOpenIds.slice() : [];
  if (!viewerOpenIds.includes(viewerOpenId)) {
    if (viewerOpenIds.length >= 3) {
      const err = new Error('位置共享绑定人数已达到3人上限');
      err.code = 'VIEWER_LIMIT_REACHED';
      throw err;
    }
    viewerOpenIds.push(viewerOpenId);
    await locationShares.doc(share.shareId).update({ data: { viewerOpenIds } });
  }
  return { bound: true, owner: false };
}

async function updateLocationShare(event) {
  const ownerOpenId = getOpenId();
  const share = await getActiveLocationShare(event.shareId);
  if (share.ownerOpenId !== ownerOpenId) {
    const err = new Error('无权更新此位置共享');
    err.code = 'SHARE_OWNER_MISMATCH';
    throw err;
  }
  const latitude = getValidLocation(event.latitude, 'latitude', -90, 90);
  const longitude = getValidLocation(event.longitude, 'longitude', -180, 180);
  const accuracy = event.accuracy === undefined ? null : getValidLocation(event.accuracy, 'accuracy', 0, 100000);
  await locationShares.doc(share.shareId).update({
    data: {
      latitude,
      longitude,
      accuracy,
      updatedAt: Date.now(),
    },
  });
  return { updated: true };
}

async function getLocationShare(event) {
  const viewerOpenId = getOpenId();
  const share = await getActiveLocationShare(event.shareId);
  const isOwner = share.ownerOpenId === viewerOpenId;
  const isViewer = Array.isArray(share.viewerOpenIds) && share.viewerOpenIds.includes(viewerOpenId);
  if (!isOwner && !isViewer) {
    const err = new Error('当前微信账号尚未绑定此位置共享');
    err.code = 'VIEWER_NOT_BOUND';
    throw err;
  }
  return {
    share: {
      shareId: share.shareId,
      status: share.status,
      permanent: share.permanent === true,
      expiresAt: share.expiresAt,
      latitude: share.latitude,
      longitude: share.longitude,
      accuracy: share.accuracy,
      updatedAt: share.updatedAt,
    },
  };
}

async function stopLocationShare(event) {
  const ownerOpenId = getOpenId();
  const share = await getActiveLocationShare(event.shareId);
  if (share.ownerOpenId !== ownerOpenId) {
    const err = new Error('无权停止此位置共享');
    err.code = 'SHARE_OWNER_MISMATCH';
    throw err;
  }
  await locationShares.doc(share.shareId).update({
    data: {
      status: 'stopped',
      stoppedAt: Date.now(),
    },
  });
  return { stopped: true };
}

exports.main = async (event) => {
  try {
    if (event.action === 'createLocationShare') {
      return await createLocationShare();
    }

    if (event.action === 'updateLocationShare') {
      return await updateLocationShare(event);
    }

    if (event.action === 'getLocationShare') {
      return await getLocationShare(event);
    }

    if (event.action === 'bindLocationShare') {
      return await bindLocationShare(event);
    }

    if (event.action === 'stopLocationShare') {
      return await stopLocationShare(event);
    }

    if (event.action === 'ocr') {
      const fileID = event.fileID || '';
      const imageBase64 = event.imageBase64 || (fileID ? await downloadFileBase64(fileID) : '');
      if (!imageBase64) {
        const err = new Error('OCR 缺少图片输入：未收到 imageBase64 或 fileID');
        err.code = 'MISSING_IMAGE';
        throw err;
      }

      const client = createOcrClient();
      const result = await client.generalBasic(imageBase64, {
        detect_direction: 'true',
        probability: 'true',
      });
      const text = normalizeText(result);
      return {
        text,
        wordsResult: result.words_result || [],
        raw: result,
      };
    }

    if (event.action === 'tts') {
      const text = String(event.text || '').trim();
      if (!text) {
        const err = new Error('TTS 缺少文字输入：text 为空');
        err.code = 'MISSING_TEXT';
        throw err;
      }

      const client = createSpeechClient();
      const response = await client.text2audio(text, {
        spd: 5,
        pit: 5,
        vol: 8,
        per: 0,
        aue: 3,
      });
      throwSpeechApiError(response);
      const audioBuffer = parseSpeechResponse(response);
      if (!audioBuffer) {
        const err = new Error('TTS 返回了非音频内容');
        err.code = 'INVALID_TTS_RESPONSE';
        throw err;
      }
      return {
        audioBase64: audioBuffer.toString('base64'),
      };
    }

    if (event.action === 'asr') {
      const fileID = event.fileID || '';
      if (!fileID) {
        const err = new Error('语音识别缺少音频输入：未收到 fileID');
        err.code = 'MISSING_AUDIO';
        throw err;
      }

      const format = String(event.format || 'wav').toLowerCase();
      const supportedFormats = ['wav', 'pcm', 'amr', 'm4a'];
      if (!supportedFormats.includes(format)) {
        const err = new Error(`语音识别不支持音频格式：${format}`);
        err.code = 'UNSUPPORTED_AUDIO_FORMAT';
        throw err;
      }

      const audioBuffer = await downloadFileBuffer(fileID);
      const client = createSpeechClient();
      const response = await client.recognize(audioBuffer, format, 16000, {
        dev_pid: 1537,
      });
      throwSpeechRecognitionError(response);
      return {
        text: normalizeSpeechText(response),
        raw: response,
      };
    }

    const err = new Error(`不支持的动作：${event.action || '空'}`);
    err.code = 'UNSUPPORTED_ACTION';
    throw err;
  } catch (err) {
    console.error('visionAi failed', err);
    return {
      error: {
        code: err.code || err.name || 'UNKNOWN_ERROR',
        message: err.message || 'unknown error',
        requestId: err.requestId || err.RequestId || '',
      },
    };
  }
};
