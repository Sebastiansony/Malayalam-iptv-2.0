import { motion, AnimatePresence } from 'motion/react';
import { Tv, Film, Clapperboard, Star, Send, Settings, ShieldAlert, Key, LogOut, X } from 'lucide-react';
import { SectionType, UserSession } from '../types';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentSection: SectionType;
  onSectionSelect: (section: SectionType) => void;
  currentUser: UserSession;
  telegramUrl: string;
  onOpenPlayerSettings: () => void;
  onOpenAdmin: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
}

export default function Sidebar({
  isOpen,
  onClose,
  currentSection,
  onSectionSelect,
  currentUser,
  telegramUrl,
  onOpenPlayerSettings,
  onOpenAdmin,
  onOpenLogin,
  onLogout
}: SidebarProps) {
  const isStaff = currentUser.role === 'admin' || currentUser.role === 'superuser';

  const menuItems = [
    { type: 'live' as SectionType, label: 'Live TV', icon: Tv },
    { type: 'movie' as SectionType, label: 'Movies', icon: Film },
    { type: 'series' as SectionType, label: 'Series', icon: Clapperboard },
    { type: 'favorites' as SectionType, label: 'My Favorites', icon: Star },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Dark Backing Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.5 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black z-50 cursor-pointer"
          />

          {/* Drawer Wrapper */}
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 220 }}
            className="fixed top-0 left-0 bottom-0 w-72 bg-slate-900 border-r border-slate-800 p-6 z-50 flex flex-col justify-between text-slate-100 shadow-2xl"
          >
            <div>
              {/* Header */}
              <div className="flex justify-between items-center mb-8 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">📺</span>
                  <span className="font-bold tracking-tight text-lg">Malayalam TV</span>
                </div>
                <button
                  onClick={onClose}
                  className="p-1.5 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* User Identity Banner */}
              <div className="bg-slate-950 border border-slate-800 p-3 rounded-xl mb-6">
                <p className="text-[10px] text-slate-500 uppercase tracking-widest font-mono">Current User</p>
                <p className="text-sm font-semibold truncate capitalize mt-0.5">👤 {currentUser.username}</p>
                {currentUser.role !== 'guest' && (
                  <span className="inline-block px-2 py-0.5 bg-indigo-950 text-indigo-400 border border-indigo-900 font-mono text-[10px] rounded-md font-bold mt-1.5 uppercase">
                    {currentUser.role}
                  </span>
                )}
              </div>

              {/* Navigation Items */}
              <div className="space-y-1.5">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentSection === item.type;
                  return (
                    <button
                      key={item.type}
                      onClick={() => {
                        onSectionSelect(item.type);
                        onClose();
                      }}
                      className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-xl cursor-pointer text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg'
                          : 'hover:bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="h-px bg-slate-800 my-6" />

              {/* Settings Action Blocks */}
              <div className="space-y-1.5">
                {telegramUrl && (
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full flex items-center gap-3.5 px-4 py-3 rounded-xl text-sm font-medium hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Send size={18} className="text-teal-400" />
                    <span>Join Telegram</span>
                  </a>
                )}

                <button
                  onClick={() => {
                    onOpenPlayerSettings();
                    onClose();
                  }}
                  className="w-full flex items-center gap-3.5 px-4 py-3 rounded-xl text-sm font-medium hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  <Settings size={18} />
                  <span>Player Setup</span>
                </button>

                {isStaff && (
                  <button
                    onClick={() => {
                      onOpenAdmin();
                      onClose();
                    }}
                    className="w-full flex items-center gap-3.5 px-4 py-3 bg-gradient-to-r from-indigo-950 to-indigo-900 border border-indigo-800 hover:brightness-110 rounded-xl text-indigo-300 text-sm font-medium cursor-pointer transition-all"
                  >
                    <ShieldAlert size={18} className="text-indigo-400 animate-pulse" />
                    <span>🛡️ {currentUser.role === 'admin' ? 'Admin Panel' : 'Checker Panel'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Auth Footer action button section */}
            <div className="pt-4 border-t border-slate-800">
              {currentUser.role === 'guest' ? (
                <button
                  onClick={() => {
                    onOpenLogin();
                    onClose();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-xl text-sm cursor-pointer transition-colors"
                >
                  <Key size={16} />
                  <span>🔑 Staff Login</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    onLogout();
                    onClose();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-950/40 border border-red-900/30 hover:bg-red-900/40 text-red-400 font-semibold rounded-xl text-sm cursor-pointer transition-colors"
                >
                  <LogOut size={16} />
                  <span>🚪 Logout</span>
                </button>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
