'use client';

import { useState, useEffect } from 'react';
import { Send, MessageCircle, Trash2, User } from 'lucide-react';
import type { Post, PostTag, ParentProfile } from '@/types/community';
import { POST_TAGS } from '@/types/community';
import { getPosts, addPost as localAddPost, addComment as localAddComment, deletePost as localDeletePost, DEMO_PROFILES } from '@/lib/community-storage';
import { postsApi } from '@/lib/api-client';
import SparkTip from '@/components/SparkTip';
import UserProfileModal from './UserProfileModal';

interface DiscussionBoardProps {
  myProfile: ParentProfile | null;
}

export default function DiscussionBoard({ myProfile }: DiscussionBoardProps) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [newPost, setNewPost] = useState('');
  const [postTag, setPostTag] = useState<PostTag>('分享');
  const [showNewPost, setShowNewPost] = useState(false);
  const [commenting, setCommenting] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [viewProfile, setViewProfile] = useState<ParentProfile | null>(null);

  // 加载帖子：优先 API，降级 localStorage
  useEffect(() => {
    (async () => {
      const res = await postsApi.list();
      if (res.data?.posts && (res.data.posts as unknown[]).length > 0) {
        setPosts(res.data.posts as Post[]);
      } else {
        setPosts(getPosts());
      }
    })();
    // 轮询刷新（其他用户的帖子/评论）
    const interval = setInterval(async () => {
      const res = await postsApi.list();
      if (res.data?.posts) setPosts(res.data.posts as Post[]);
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const handleAddPost = async () => {
    if (!newPost.trim() || !myProfile) return;
    const res = await postsApi.create({ content: newPost.trim(), tag: postTag });
    if (res.data?.post) {
      setPosts(prev => [res.data!.post as Post, ...prev]);
    } else {
      const post = localAddPost(myProfile.id, myProfile.nickname, myProfile.city, newPost.trim(), postTag);
      setPosts(prev => [post, ...prev]);
    }
    setNewPost('');
    setShowNewPost(false);
  };

  const handleAddComment = async (postId: string) => {
    if (!commentText.trim() || !myProfile) return;
    const cleanContent = commentText.trim();
    const newComment = {
      id: 'c_' + Date.now().toString(36),
      authorId: myProfile.id,
      authorNickname: myProfile.nickname,
      content: cleanContent,
      createdAt: new Date().toISOString(),
    };
    // 同步写 localStorage + 后台发 API（不阻塞 UI）
    localAddComment(postId, myProfile.id, myProfile.nickname, cleanContent);
    fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commentPostId: postId, commentContent: cleanContent }),
    }).catch(() => {});
    // 函数式更新 UI
    setPosts(prev => prev.map(p =>
      p.id === postId ? { ...p, comments: [...p.comments, newComment] } : p
    ));
    setCommentText('');
    setCommenting(null);
  };

  const handleDelete = async (id: string) => {
    await postsApi.delete(id);
    localDeletePost(id);
    setPosts(prev => prev.filter(p => p.id !== id));
  };

  return (
    <div className="space-y-4">
      {/* 未登录提示 */}
      {!myProfile && (
        <div className="bg-amber-50 rounded-2xl border border-amber-100 p-3">
          <p className="text-sm text-amber-700">💡 先在上方设置你的昵称和城市，才能发帖和评论。</p>
        </div>
      )}

      {/* 发帖按钮 */}
      {myProfile && !showNewPost && (
        <div className="space-y-2">
          <button
            onClick={() => setShowNewPost(true)}
            className="w-full flex items-center justify-center gap-2 p-4 border-2 border-dashed
                       border-amber-200 rounded-2xl text-amber-500 hover:bg-amber-50 transition-all text-sm"
            type="button"
          >
            <Send className="w-4 h-4" />
            说点什么…
          </button>
          {/* 发帖灵感 */}
          <div className="flex gap-1.5 flex-wrap">
            {[
              '今天带孩子去公园，他主动和一个小朋友笑了。',
              '有没有用过XX感统机构的家长？求真实反馈。',
              '孩子最近反复开关门，有经验的家长知道这表示什么吗？',
              '分享一个让我觉得自己不是一个人的瞬间。',
            ].map((hint, i) => (
              <button
                key={i}
                onClick={() => { setPostTag('分享'); setNewPost(hint); setShowNewPost(true); }}
                className="text-xs text-stone-400 hover:text-amber-600 bg-stone-50 hover:bg-amber-50
                           px-2.5 py-1 rounded-full transition-colors border border-stone-100 hover:border-amber-100"
                type="button"
              >
                💭 {hint}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 发帖表单 */}
      {showNewPost && (
        <div className="bg-white rounded-2xl border border-amber-200 p-4 space-y-3">
          <SparkTip
            tipId="discussion-post-tags"
            title="选择标签"
            desc="每个帖子都需要一个标签来帮助其他家长快速找到你。「求助」是找人帮忙，「分享」是交流经验，「资源」是推荐好东西，「心情」是说说心里话。"
            example="标签选「求助」，内容写：有没有家长用过朝阳区的感统机构？求真实反馈。"
            trigger={showNewPost}
          />
          <div className="flex gap-1.5 flex-wrap">
            {POST_TAGS.map(({ key, label, color }) => (
              <button
                key={key}
                onClick={() => setPostTag(key)}
                className={`px-3 py-1 rounded-full text-xs border transition-all ${
                  postTag === key
                    ? color
                    : 'bg-stone-50 text-stone-400 border-transparent hover:bg-stone-100'
                }`}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <textarea
            value={newPost}
            onChange={e => setNewPost(e.target.value)}
            placeholder="分享你的经历、问题、资源或者心情…"
            className="w-full min-h-[80px] p-3 rounded-xl border border-stone-200 text-sm
                       resize-none focus:outline-none focus:ring-2 focus:ring-amber-200"
          />

          <div className="flex gap-2">
            <button
              onClick={() => setShowNewPost(false)}
              className="flex-1 py-2 text-sm text-stone-500 hover:bg-stone-50 rounded-xl"
              type="button"
            >
              取消
            </button>
            <button
              onClick={handleAddPost}
              disabled={!newPost.trim()}
              className="flex-1 py-2 bg-amber-500 text-white text-sm font-medium rounded-xl
                         hover:bg-amber-600 disabled:opacity-30 transition-all"
              type="button"
            >
              发布
            </button>
          </div>
        </div>
      )}

      {/* 帖子列表 */}
      <div className="space-y-3">
        {posts.length === 0 && (
          <div className="text-center py-12">
            <MessageCircle className="w-10 h-10 text-stone-200 mx-auto mb-3" />
            <p className="text-stone-400 text-sm">还没有帖子。成为第一个分享的人吧。</p>
          </div>
        )}

        {posts.map(post => {
          const tagInfo = POST_TAGS.find(t => t.key === post.tag);
          return (
            <div key={post.id} className="bg-white rounded-xl border border-stone-100 p-4
                                          hover:border-amber-100 transition-colors">
              {/* 帖子头 */}
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const demo = DEMO_PROFILES.find(d => d.id === post.authorId);
                      setViewProfile(demo || {
                        id: post.authorId, nickname: post.authorNickname, city: post.city,
                        district: '', childAgeRange: '', childDiagnosis: '', bio: '', contactPreference: '', avatar: '', createdAt: '',
                      });
                    }}
                    className="w-7 h-7 rounded-full bg-amber-100 flex items-center justify-center hover:ring-2 ring-amber-300 transition-all shrink-0 overflow-hidden"
                    type="button" title={`查看 ${post.authorNickname} 的主页`}
                  >
                    {(() => {
                      const demo = DEMO_PROFILES.find(d => d.id === post.authorId);
                      return demo?.avatar ? (
                        <img src={demo.avatar} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-3.5 h-3.5 text-amber-600" />
                      );
                    })()}
                  </button>
                  <button onClick={() => {
                    const demo = DEMO_PROFILES.find(d => d.id === post.authorId);
                    setViewProfile(demo || {
                      id: post.authorId, nickname: post.authorNickname, city: post.city,
                      district: '', childAgeRange: '', childDiagnosis: '', bio: '', contactPreference: '', avatar: '', createdAt: '',
                    });
                  }} className="hover:text-amber-600 transition-colors" type="button">
                    <span className="text-sm font-medium text-stone-700">{post.authorNickname}</span>
                  </button>
                  <span className="text-xs text-stone-400">{post.city}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded-full border ${tagInfo?.color}`}>
                    {post.tag}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-stone-400">
                    {new Date(post.createdAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
                  </span>
                  {myProfile && post.authorId === myProfile.id && (
                    <button onClick={() => handleDelete(post.id)} className="text-stone-300 hover:text-red-400" type="button">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* 帖子内容 */}
              <p className="text-sm text-stone-700 leading-relaxed mb-3">{post.content}</p>

              {/* 评论 */}
              {post.comments.length > 0 && (
                <div className="border-t border-stone-50 pt-2 space-y-2 mb-2">
                  {post.comments.map(c => (
                    <div key={c.id} className="pl-3 border-l-2 border-amber-100">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="text-xs font-medium text-stone-600">{c.authorNickname}</span>
                        <span className="text-xs text-stone-400">
                          {new Date(c.createdAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
                        </span>
                      </div>
                      <p className="text-sm text-stone-600">{c.content}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* 评论按钮 */}
              {myProfile && (
                <div>
                  {commenting === post.id ? (
                    <div className="flex gap-2 mt-2">
                      <input
                        value={commentText}
                        onChange={e => setCommentText(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleAddComment(post.id)}
                        placeholder="写下你的回应…"
                        className="flex-1 px-3 py-1.5 rounded-lg border border-stone-200 text-sm
                                   focus:outline-none focus:ring-1 focus:ring-amber-200"
                        autoFocus
                      />
                      <button
                        onClick={() => handleAddComment(post.id)}
                        disabled={!commentText.trim()}
                        className="px-3 py-1.5 bg-amber-500 text-white text-sm rounded-lg
                                   hover:bg-amber-600 disabled:opacity-30 transition-all"
                        type="button"
                      >
                        回复
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setCommenting(post.id)}
                      className="text-xs text-stone-400 hover:text-amber-600 transition-colors"
                      type="button"
                    >
                      回应
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 网上先例参考 */}
      <div className="mt-8 bg-gradient-to-br from-amber-50 to-yellow-50 rounded-2xl border border-amber-100 p-4">
        <p className="text-xs text-amber-600 font-medium mb-3">🌐 已经发生的真实社区</p>
        <div className="space-y-2">
          {[
            {
              title: 'MyAutismTeam（美国）',
              desc: '全球最大的自闭症家长社交平台，超过 25 万家长在上面找到同类人。核心功能：按孩子的诊断类型和位置匹配家长。',
              takeaway: '不靠内容，靠"人"连接——找到和你的孩子情况最像的那个家庭。',
            },
            {
              title: 'Scope（英国）',
              desc: '残疾儿童家长在线社区，运营超过 20 年。最核心的功能是"Ask a Parent"——新家长提问题，老家长回答。',
              takeaway: '问答匹配的信任度远高于论坛发帖。',
            },
            {
              title: '大米和小米（中国）',
              desc: '国内最大的自闭症服务平台，从媒体内容起家，后扩展到线下康复中心和家长社区。',
              takeaway: '特殊儿童家长愿意为信任付费——前提是你先给了他们真正需要的东西。',
            },
            {
              title: '深圳"星星之家"家长互助会',
              desc: '完全由家长自发组织的线下互助网络，从微信群发展到 200+ 家庭。没有 App，只有微信群和月度聚会。',
              takeaway: '线下见面是最强的粘合剂。线上社区的任务是把人送到线下。',
            },
          ].map((ref, i) => (
            <details key={i} className="group">
              <summary className="text-sm font-medium text-stone-700 cursor-pointer hover:text-amber-700 transition-colors list-none">
                <span className="mr-1 text-xs text-amber-400 group-open:hidden">▶</span>
                <span className="mr-1 text-xs text-amber-400 hidden group-open:inline">▼</span>
                {ref.title}
              </summary>
              <div className="mt-1.5 ml-4 pl-3 border-l-2 border-amber-100 space-y-1">
                <p className="text-xs text-stone-500">{ref.desc}</p>
                <p className="text-xs text-amber-600 italic">💡 {ref.takeaway}</p>
              </div>
            </details>
          ))}
        </div>
      </div>

      {/* 用户主页弹窗 */}
      {viewProfile && (
        <UserProfileModal
          profile={viewProfile}
          onClose={() => setViewProfile(null)}
          onChat={() => setViewProfile(null)}
          onAddFriend={() => setViewProfile(null)}
        />
      )}
    </div>
  );
}
