// ===== 守望社区数据存储 =====

import type { ParentProfile, Post, PostTag, Comment, CommunityData } from '@/types/community';

const STORAGE_KEY = 'star-sprout-community';

function isClient(): boolean { return typeof window !== 'undefined'; }

function load(): CommunityData {
  if (!isClient()) return { myProfile: null, posts: [], friendRequests: [], friends: [], conversations: [], messages: [] };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // 首次访问：将演示数据写入 localStorage 并返回
      const demo = getDemoData();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(demo));
      return demo;
    }
    const parsed = JSON.parse(raw);
    // 数据迁移：确保新字段存在
    if (!parsed.friendRequests) parsed.friendRequests = [];
    if (!parsed.friends) parsed.friends = [];
    if (!parsed.conversations) parsed.conversations = [];
    if (!parsed.messages) parsed.messages = [];
    return parsed as CommunityData;
  } catch {
    const demo = getDemoData();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(demo));
    return demo;
  }
}

function save(data: CommunityData): void {
  if (!isClient()) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
}

// ===== 个人档案 =====

export function saveProfile(profile: ParentProfile): void {
  const data = load();
  data.myProfile = profile;
  save(data);
}

export function getMyProfile(): ParentProfile | null {
  return load().myProfile;
}

// ===== 帖子 =====

export function addPost(authorId: string, authorNickname: string, city: string, content: string, tag: PostTag): Post {
  const data = load();
  const post: Post = {
    id: genId(), authorId, authorNickname, content, tag, city,
    createdAt: new Date().toISOString(),
    comments: [],
  };
  data.posts.unshift(post);
  save(data);
  return post;
}

export function getPosts(): Post[] {
  return load().posts;
}

export function addComment(postId: string, authorId: string, authorNickname: string, content: string): void {
  const data = load();
  const post = data.posts.find(p => p.id === postId);
  if (post) {
    post.comments.push({
      id: genId(), authorId, authorNickname, content,
      createdAt: new Date().toISOString(),
    });
    save(data);
  }
}

export function deletePost(id: string): void {
  const data = load();
  data.posts = data.posts.filter(p => p.id !== id);
  save(data);
}

// ===== 好友系统 =====

export function sendFriendRequest(
  fromId: string, fromNickname: string,
  toId: string, toNickname: string, message: string
): void {
  const data = load();
  // Don't send duplicate requests
  const exists = data.friendRequests.find(r =>
    r.fromId === fromId && r.toId === toId && r.status === 'pending'
  );
  if (exists) return;

  data.friendRequests.push({
    id: genId(), fromId, fromNickname, toId, toNickname, message,
    status: 'pending', createdAt: new Date().toISOString(),
  });
  save(data);
}

export function getPendingRequests(): import('@/types/community').FriendRequest[] {
  const data = load();
  return data.friendRequests.filter(r => r.status === 'pending');
}

export function getSentRequests(): import('@/types/community').FriendRequest[] {
  const data = load();
  if (!data.myProfile) return [];
  return data.friendRequests.filter(r => r.fromId === data.myProfile!.id && r.status === 'pending');
}

export function acceptFriendRequest(requestId: string): void {
  const data = load();
  const req = data.friendRequests.find(r => r.id === requestId);
  if (!req || !data.myProfile) return;
  req.status = 'accepted';
  if (!data.friends.includes(req.fromId)) data.friends.push(req.fromId);
  if (!data.friends.includes(req.toId)) data.friends.push(req.toId);
  save(data);
}

export function declineFriendRequest(requestId: string): void {
  const data = load();
  const req = data.friendRequests.find(r => r.id === requestId);
  if (req) req.status = 'declined';
  save(data);
}

export function getFriends(): import('@/types/community').ParentProfile[] {
  const data = load();
  if (!data.myProfile) return [];
  const allProfiles = [data.myProfile, ...DEMO_PROFILES];
  return allProfiles.filter(p => data.friends.includes(p.id) && p.id !== data.myProfile!.id);
}

export function removeFriend(friendId: string): void {
  const data = load();
  data.friends = data.friends.filter(id => id !== friendId);
  save(data);
}

// ===== 消息系统 =====

export function getOrCreateConversation(friendId: string, friendNickname: string, myId?: string, myNickname?: string): import('@/types/community').Conversation {
  const data = load();
  const mId = myId || data.myProfile?.id;
  const mNick = myNickname || data.myProfile?.nickname;
  if (!mId || !mNick) throw new Error('No profile');
  const existing = data.conversations.find(c =>
    c.participants.includes(mId) && c.participants.includes(friendId)
  );
  if (existing) return existing;

  const conv: import('@/types/community').Conversation = {
    id: genId(),
    participants: [mId, friendId],
    participantNames: [mNick, friendNickname],
    lastMessage: '',
    lastMessageAt: new Date().toISOString(),
    unread: 0,
  };
  data.conversations.push(conv);
  save(data);
  return conv;
}

export function sendMessage(conversationId: string, content: string, senderId?: string, senderNickname?: string): void {
  const data = load();
  // 优先使用传入的 sender，fallback 到 localStorage 中的 myProfile
  const sId = senderId || data.myProfile?.id;
  const sNick = senderNickname || data.myProfile?.nickname;
  if (!sId || !sNick) return;
  const msg: import('@/types/community').ChatMessage = {
    id: genId(),
    conversationId,
    senderId: sId,
    senderNickname: sNick,
    content: content.trim(),
    createdAt: new Date().toISOString(),
  };
  data.messages.push(msg);

  // Update conversation metadata
  const conv = data.conversations.find(c => c.id === conversationId);
  if (conv) {
    conv.lastMessage = content.trim();
    conv.lastMessageAt = msg.createdAt;
    // 只给非发送者增加未读数
    const otherId = conv.participants.find(p => p !== sId);
    if (otherId) {
      const unreadKey = `unread_${otherId}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (conv as any)[unreadKey] = ((conv as any)[unreadKey] || 0) + 1;
    }
  }
  save(data);
}

/** 获取当前用户在某对话中的未读数 */
export function getUnreadCount(conversationId: string, userId: string): number {
  const data = load();
  const conv = data.conversations.find(c => c.id === conversationId);
  if (!conv) return 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((conv as any)[`unread_${userId}`] as number) || 0;
}

/** 标记对话已读 */
export function markConversationRead(conversationId: string, userId?: string): void {
  const data = load();
  const conv = data.conversations.find(c => c.id === conversationId);
  if (!conv) return;
  const uid = userId || data.myProfile?.id;
  if (uid) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (conv as any)[`unread_${uid}`] = 0;
  }
  save(data);
}

export function getMessages(conversationId: string): import('@/types/community').ChatMessage[] {
  const data = load();
  return data.messages.filter(m => m.conversationId === conversationId).sort((a, b) =>
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export function getConversations(myId?: string): import('@/types/community').Conversation[] {
  const data = load();
  const uid = myId || data.myProfile?.id;
  if (!uid) return [];
  return data.conversations.filter(c => c.participants.includes(uid))
    .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
    .map(c => ({
      ...c,
      unread: getUnreadCount(c.id, uid),
    }));
}

// ===== 按城市筛选附近的家庭 =====

export function getNearbyFamilies(city: string): ParentProfile[] {
  const data = load();
  const others = DEMO_PROFILES.filter(p => {
    if (data.myProfile && p.id === data.myProfile.id) return false;
    if (!city) return true;
    return p.city.includes(city) || city.includes(p.city);
  });
  return others;
}

// ===== 演示数据 =====

const DEMO_PROFILES: ParentProfile[] = [
  {
    id: 'demo-p-1', nickname: '星星妈妈', city: '北京', district: '朝阳区',
    childAgeRange: '4-6岁', childDiagnosis: '中度自闭症',
    bio: '孩子四岁确诊，现在在学AAC。希望能找到可以一起交流的家长。',
    contactPreference: '先在平台聊天，熟悉后可以加微信', avatar: '', createdAt: '',
  },
  {
    id: 'demo-p-2', nickname: '乐乐爸爸', city: '北京', district: '海淀区',
    childAgeRange: '6-8岁', childDiagnosis: '轻度自闭症（阿斯伯格）',
    bio: '孩子上小学了，社交方面有困难但学业不错。想交流融合教育经验。',
    contactPreference: '可以在平台留言交流', avatar: '', createdAt: '',
  },
  {
    id: 'demo-p-3', nickname: '小雨妈咪', city: '上海', district: '浦东新区',
    childAgeRange: '2-4岁', childDiagnosis: '刚确诊，还在了解中',
    bio: '两个月前确诊的，现在很迷茫。希望能听到过来人的分享。',
    contactPreference: '愿意加微信或线下见面', avatar: '', createdAt: '',
  },
  {
    id: 'demo-p-4', nickname: '大树的日常', city: '北京', district: '丰台区',
    childAgeRange: '8-12岁', childDiagnosis: '重度自闭症，无口语',
    bio: '走了很长的路，现在孩子用PECS沟通。有经验也有教训，愿意分享。',
    contactPreference: '平台聊天或线下约公园', avatar: '', createdAt: '',
  },
  {
    id: 'demo-p-5', nickname: '麦子熟了', city: '广州', district: '天河区',
    childAgeRange: '6-8岁', childDiagnosis: '中度自闭症',
    bio: '孩子特别喜欢音乐，在学钢琴。想找有共同兴趣的家庭一起玩。',
    contactPreference: '先线上聊，合适的话线下见面', avatar: '', createdAt: '',
  },
  {
    id: 'demo-p-6', nickname: '阳光灿烂', city: '上海', district: '闵行区',
    childAgeRange: '4-6岁', childDiagnosis: '轻度自闭症',
    bio: '全职在家带孩子做干预，希望能和附近的家长互相支持。',
    contactPreference: '任何方式都可以', avatar: '', createdAt: '',
  },
  {
    id: 'demo-p-7', nickname: '默默守护', city: '深圳', district: '南山区',
    childAgeRange: '2-4岁', childDiagnosis: '疑似，还在排队评估',
    bio: '排队等评估要半年，这段时间很难熬。有同样在等的吗？',
    contactPreference: '线上聊天就好，还没准备好见面', avatar: '', createdAt: '',
  },
  {
    id: 'demo-p-8', nickname: '风中百合', city: '成都', district: '武侯区',
    childAgeRange: '12-16岁', childDiagnosis: '中度自闭症',
    bio: '孩子青春期了，新的挑战。想和有类似经历的家长交流。',
    contactPreference: '平台留言', avatar: '', createdAt: '',
  },
];

const DEMO_POSTS: Post[] = [
  {
    id: 'demo-post-1', authorId: 'demo-p-1', authorNickname: '星星妈妈', city: '北京',
    tag: '求助', content: '大家有没有推荐的北京朝阳区这边的感统训练机构？孩子四岁，中度，现在去的这家感觉不太合适，想换一家试试。',
    createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
    comments: [
      { id: 'demo-c-1', authorId: 'demo-p-4', authorNickname: '大树的日常', content: '朝阳大悦城附近有一家叫"小树苗"的，我们去过半年，老师很耐心。你可以了解一下。', createdAt: new Date(Date.now() - 3600000 * 2).toISOString() },
      { id: 'demo-c-2', authorId: 'demo-p-2', authorNickname: '乐乐爸爸', content: '海淀这边有家还不错，但离你远了点。建议先试课，每家都试试看孩子的反应。', createdAt: new Date(Date.now() - 3600000).toISOString() },
    ],
  },
  {
    id: 'demo-post-2', authorId: 'demo-p-3', authorNickname: '小雨妈咪', city: '上海',
    tag: '心情', content: '今天孩子第一次主动抱了我。确诊两个月了，这是第一次觉得——不管怎样，他是我的孩子，他会用自己的方式爱我。',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    comments: [
      { id: 'demo-c-3', authorId: 'demo-p-6', authorNickname: '阳光灿烂', content: '看哭了。每个孩子都有表达爱的方式，只是我们要学会读懂。你看到了，真好。', createdAt: new Date(Date.now() - 43200000).toISOString() },
    ],
  },
  {
    id: 'demo-post-3', authorId: 'demo-p-4', authorNickname: '大树的日常', city: '北京',
    tag: '分享', content: '分享一个用了半年的PECS自制卡片模板，用家里的打印机就能打。比买的便宜多了，而且可以定制孩子喜欢的东西。需要的家长留言我发你。',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    comments: [],
  },
  {
    id: 'demo-post-4', authorId: 'demo-p-5', authorNickname: '麦子熟了', city: '广州',
    tag: '资源', content: '广州这边有个针对特殊儿童的音乐治疗公益项目，在天河区，免费的。我家孩子在那边上了三个月了，每次去都很开心。有兴趣的可以私我了解详情。',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    comments: [],
  },
];

function getDemoData(): CommunityData {
  return {
    myProfile: null,
    posts: DEMO_POSTS,
    friendRequests: [],
    friends: [],
    conversations: [],
    messages: [],
  };
}

export { DEMO_PROFILES };
