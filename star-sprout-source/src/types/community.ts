// ===== 守望社区 — 自闭症儿童家长社交平台 =====

// ===== 家长档案 =====
export interface ParentProfile {
  id: string;
  nickname: string;           // 昵称
  city: string;               // 城市（自填）
  district: string;           // 区/县（自填）
  childAgeRange: string;      // 孩子年龄段
  childDiagnosis: string;     // 诊断情况（可选）
  bio: string;                // 一句话介绍
  contactPreference: string;  // 愿意如何被联系
  avatar: string;             // 头像（URL 或 base64）
  createdAt: string;
}

// ===== 帖子 =====
export interface Post {
  id: string;
  authorId: string;
  authorNickname: string;
  content: string;
  tag: PostTag;
  city: string;               // 发帖者城市
  createdAt: string;
  comments: Comment[];
}

export type PostTag = '求助' | '分享' | '资源' | '心情' | '问答';

export const POST_TAGS: { key: PostTag; label: string; color: string }[] = [
  { key: '求助', label: '求助', color: 'bg-red-50 text-red-700 border-red-200' },
  { key: '分享', label: '分享', color: 'bg-green-50 text-green-700 border-green-200' },
  { key: '资源', label: '资源', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { key: '心情', label: '心情', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  { key: '问答', label: '问答', color: 'bg-amber-50 text-amber-700 border-amber-200' },
];

export interface Comment {
  id: string;
  authorId: string;
  authorNickname: string;
  content: string;
  createdAt: string;
}

// ===== 连接请求 =====
export interface ConnectRequest {
  id: string;
  fromId: string;
  fromNickname: string;
  toId: string;
  message: string;
  createdAt: string;
}

// ===== 好友系统 =====
export interface FriendRequest {
  id: string;
  fromId: string;
  fromNickname: string;
  toId: string;
  toNickname: string;
  message: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderNickname: string;
  content: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  participants: string[];      // [myId, friendId]
  participantNames: string[];  // [myNickname, friendNickname]
  lastMessage: string;
  lastMessageAt: string;
  unread: number;
}

// ===== 整体数据 =====
export interface CommunityData {
  myProfile: ParentProfile | null;
  posts: Post[];
  friendRequests: FriendRequest[];
  friends: string[];           // friend profile IDs
  conversations: Conversation[];
  messages: ChatMessage[];
}
