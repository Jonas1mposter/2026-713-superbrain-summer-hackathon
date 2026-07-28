'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Sparkles, BookOpen, Lightbulb, Heart, Users } from 'lucide-react';

export default function Navbar() {
  const pathname = usePathname();

  const links = [
    { href: '/', label: '首页', icon: Sparkles },
    { href: '/diary', label: '观察日记', icon: BookOpen },
    { href: '/insights', label: '可能性地图', icon: Lightbulb },
    { href: '/xingyu', label: '星语', icon: Heart, accent: 'purple' },
    { href: '/community', label: '守望', icon: Users, accent: 'emerald' },
  ];

  return (
    <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-amber-100">
      <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 group">
          <span className="text-2xl">🌱</span>
          <span className="font-bold text-lg text-amber-900 group-hover:text-amber-700 transition-colors">
            星芽
          </span>
        </Link>

        <div className="flex items-center gap-1">
          {links.map(({ href, label, icon: Icon, accent }) => {
            const isActive = pathname === href;
            const accentColor = accent === 'purple'
              ? 'bg-purple-100 text-purple-800'
              : accent === 'emerald'
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-900';
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                  isActive
                    ? accentColor
                    : 'text-stone-500 hover:text-stone-700 hover:bg-stone-50'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
