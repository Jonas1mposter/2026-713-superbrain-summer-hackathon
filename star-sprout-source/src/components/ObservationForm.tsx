'use client';

import { useState, useRef, useCallback } from 'react';
import { Send, Mic, MicOff, Sparkles } from 'lucide-react';
import SparkTip from './SparkTip';

interface ObservationFormProps {
  onSubmit: (content: string) => void;
  isProcessing: boolean;
}

export default function ObservationForm({ onSubmit, isProcessing }: ObservationFormProps) {
  const [content, setContent] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [hasFocused, setHasFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 自动调整文本框高度
  const adjustHeight = useCallback(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 200) + 'px';
    }
  }, []);

  const handleSubmit = () => {
    if (!content.trim() || isProcessing) return;
    onSubmit(content.trim());
    setContent('');
    // 重置高度
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // 语音输入（使用 Web Speech API）
  const toggleVoice = () => {
    if (isListening) {
      window.speechSynthesis?.cancel();
      setIsListening(false);
      return;
    }

    const SpeechRecognition = (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert('你的浏览器不支持语音输入。请使用 Chrome 浏览器。');
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new (SpeechRecognition as any)();
    recognition.lang = 'zh-CN';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const transcript = Array.from(event.results)
        .map(r => r[0].transcript)
        .join('');
      setContent(prev => {
        // 替换最后一句（如果是 interim）
        const newContent = prev + transcript;
        return newContent;
      });
      adjustHeight();
    };

    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognition.start();
    setIsListening(true);
  };

  // 示例提示
  const examplePrompts = [
    '今天孩子在做什么的时候最投入？',
    '有没有哪个瞬间让你觉得"他/她注意到的东西好特别"？',
    '孩子在自由玩耍时，反复做了什么事？',
  ];

  const handleExampleClick = (prompt: string) => {
    setContent(prev => prev ? prev + '\n\n' + prompt : prompt);
    setTimeout(adjustHeight, 50);
  };

  return (
    <div className="space-y-3">
      {/* 星火提示 */}
      <SparkTip
        tipId="diary-input-example"
        title="如何记录？"
        desc="不需要专业术语——像跟朋友聊天那样，写下孩子让你心头一动的小瞬间。AI 会帮你发现其中的能力线索。"
        example="今天带他去超市，他在停车场看了很久的车轮，一个一个比较螺丝的数量。我从来没有注意过这个。"
        trigger={hasFocused}
      />

      {/* 输入区域 */}
      <div className="relative">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={e => {
            setContent(e.target.value);
            adjustHeight();
          }}
          onFocus={() => setHasFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder="记录孩子今天让你心头一动的小瞬间…&#10;不用结构化，就像跟朋友聊天一样写下来。"
          className="w-full min-h-[100px] p-4 pr-12 rounded-2xl border border-amber-200 bg-amber-50/50
                     placeholder:text-stone-400 text-stone-800
                     focus:outline-none focus:ring-2 focus:ring-amber-300 focus:border-amber-300
                     resize-none text-base leading-relaxed transition-all"
          disabled={isProcessing}
        />

        {/* 语音按钮 */}
        <button
          onClick={toggleVoice}
          className={`absolute right-3 bottom-3 p-2 rounded-full transition-all ${
            isListening
              ? 'bg-red-100 text-red-500 animate-pulse'
              : 'bg-white text-stone-400 hover:text-amber-600 hover:bg-amber-50'
          }`}
          title={isListening ? '停止录音' : '语音输入'}
          type="button"
        >
          {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
      </div>

      {/* 提交按钮 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          {examplePrompts.slice(0, 2).map((prompt, i) => (
            <button
              key={i}
              onClick={() => handleExampleClick(prompt)}
              className="text-xs text-stone-400 hover:text-amber-600 bg-stone-50 hover:bg-amber-50
                         px-2.5 py-1 rounded-full transition-colors border border-stone-100 hover:border-amber-100"
              type="button"
              disabled={isProcessing}
            >
              {prompt}
            </button>
          ))}
        </div>

        <button
          onClick={handleSubmit}
          disabled={!content.trim() || isProcessing}
          className="flex items-center gap-2 px-5 py-2.5 bg-amber-500 text-white rounded-full font-medium
                     hover:bg-amber-600 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed
                     transition-all shadow-sm hover:shadow-md"
          type="button"
        >
          {isProcessing ? (
            <>
              <Sparkles className="w-4 h-4 animate-spin" />
              <span>分析中…</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>记录并发现</span>
            </>
          )}
        </button>
      </div>

      <p className="text-xs text-stone-400 text-center">
        按 Ctrl + Enter 快速提交 · 你的记录只保存在本地浏览器中
      </p>
    </div>
  );
}

// SpeechRecognition 类型声明
interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
}
