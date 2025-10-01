import React, { useState, useEffect, createContext, useContext, ReactNode, useCallback } from 'react';
import { HashRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { Session, RealtimeChannel } from '@supabase/supabase-js';
import { Profile, Notification } from './types';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';

// Page imports
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Users from './pages/Users';
import Sponsors from './pages/Sponsors';
import Tasks from './pages/Tasks';
import Submissions from './pages/Submissions';
import Speakers from './pages/Speakers';
import Program from './pages/Program';
import Finance from './pages/Finance';
import Documents from './pages/Documents';
import Settings from './pages/Settings';
import RoleManagement from './pages/settings/RoleManagement';
import EmailSettings from './pages/settings/EmailSettings';
import ZaloSettings from './pages/settings/ZaloSettings';
import EmailTemplates from './pages/settings/EmailTemplates';
import AbitstoreSettings from './pages/settings/AbitstoreSettings'; // Import the new component
import NotFound from './pages/NotFound';

// Component imports
import Sidebar from './components/Sidebar';
import Header from './components/Header';

// Auth context
interface AuthContextType {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  notifications: Notification[];
  permissions: string[];
  hasPermission: (permission: string) => boolean;
  logout: () => void;
  markNotificationAsRead: (id: number) => Promise<void>;
  clearAllNotifications: () => Promise<void>;
  createNotification: (notification: Omit<Notification, 'id' | 'created_at' | 'read' | 'user_id'> & { user_id: string }) => Promise<void>;
  notifyAdmins: (message: string, link: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};

// Auth provider component
const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [session, setSession] = useState<Session | null>(null);
    const [profile, setProfile] = useState<Profile | null>(null);
    const [loading, setLoading] = useState(true);
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [permissions, setPermissions] = useState<string[]>([]);

    useEffect(() => {
        const getSession = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            setSession(session);
            setLoading(false);
            
            const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
                setSession(session);
            });
    
            return () => {
                authListener.subscription.unsubscribe();
            };
        };
        
        getSession();
    }, []);

    useEffect(() => {
        const fetchUserData = async () => {
            if (session?.user) {
                // Fetch profile
                const { data: profileData, error: profileError } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', session.user.id)
                    .single();
                
                if (profileError) {
                    console.error("Error fetching profile:", profileError.message);
                    setProfile(null);
                    setPermissions([]);
                    return;
                }

                setProfile(profileData);

                // Fetch permissions for the user's role
                if (profileData?.role) {
                    const { data: permissionData, error: permissionError } = await supabase
                        .from('role_permissions')
                        .select('permission')
                        .eq('role', profileData.role);
                    
                    if (!permissionError && permissionData) {
                        setPermissions(permissionData.map(p => p.permission));
                    } else {
                        console.error("Error fetching permissions:", permissionError?.message);
                        setPermissions([]); // Default to no permissions if fetch fails
                    }
                }

                // Fetch initial notifications
                const { data: notificationsData, error: notificationsError } = await supabase
                    .from('notifications')
                    .select('*')
                    .eq('user_id', session.user.id)
                    .order('created_at', { ascending: false });

                if (!notificationsError) setNotifications(notificationsData || []);

            } else {
                setProfile(null);
                setNotifications([]);
                setPermissions([]);
            }
        };

        fetchUserData();
        
        let channel: RealtimeChannel;
        if (session?.user) {
             channel = supabase
                .channel('public:notifications')
                .on(
                    'postgres_changes',
                    { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${session.user.id}` },
                    (payload) => {
                        setNotifications(currentNotifications => [payload.new as Notification, ...currentNotifications]);
                    }
                )
                .subscribe();
        }
            
        return () => {
            if (channel) {
                supabase.removeChannel(channel);
            }
        };

    }, [session]);

    const logout = useCallback(async () => {
        await supabase.auth.signOut();
    }, []);
    
    const markNotificationAsRead = useCallback(async (id: number) => {
        setNotifications(currentNotifications => 
            currentNotifications.map(n => n.id === id ? { ...n, read: true } : n)
        );
        await supabase.from('notifications').update({ read: true }).eq('id', id);
    }, []);

    const clearAllNotifications = useCallback(async () => {
        setNotifications(currentNotifications => {
            const notificationIds = currentNotifications.filter(n => !n.read).map(n => n.id);
            if (notificationIds.length > 0) {
               supabase.from('notifications').update({ read: true }).in('id', notificationIds);
            }
            return currentNotifications.map(n => ({ ...n, read: true }));
        });
    }, []);

    const createNotification = useCallback(async (notification: Omit<Notification, 'id' | 'created_at' | 'read'>) => {
        const { error } = await supabase.from('notifications').insert([{ ...notification, read: false }]);
        if (error) console.error('Error creating notification:', error.message);
    }, []);

    const notifyAdmins = useCallback(async (message: string, link: string) => {
        const { data: admins, error } = await supabase
            .from('profiles')
            .select('id')
            .eq('role', 'Quản trị viên');
        
        if (error || !admins) {
            console.error("Error fetching admins to notify:", error);
            return;
        }

        const notificationsToInsert = admins.map(admin => ({
            user_id: admin.id,
            message,
            link,
            read: false,
        }));
        
        const { error: insertError } = await supabase.from('notifications').insert(notificationsToInsert);
        if (insertError) console.error('Error creating admin notifications:', insertError.message);
    }, []);
    
    const hasPermission = useCallback((permission: string): boolean => {
        // Super admin role always has all permissions, as a safeguard.
        if (profile?.role === 'Quản trị viên') {
            return true;
        }
        return permissions.includes(permission);
    }, [profile, permissions]);

    const value: AuthContextType = {
        session,
        profile,
        loading,
        notifications,
        permissions,
        hasPermission,
        logout,
        markNotificationAsRead,
        clearAllNotifications,
        createNotification,
        notifyAdmins,
    };

    return <AuthContext.Provider value={value}>{!loading && children}</AuthContext.Provider>;
};

// Protected route component that also serves as the main layout
const ProtectedLayout: React.FC = () => {
    const { session, loading } = useAuth();
    const location = useLocation();
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);

    if (loading) {
        return <div className="flex items-center justify-center h-screen">Loading...</div>;
    }

    if (!session) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    return (
        <div className="flex h-screen bg-gray-50 font-sans">
            <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
            <div className="flex-1 flex flex-col overflow-hidden">
                <Header onMenuClick={() => setIsSidebarOpen(true)} />
                <main className="flex-1 overflow-x-hidden overflow-y-auto bg-gray-50">
                    <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
                        <Outlet />
                    </div>
                </main>
            </div>
            {isSidebarOpen && (
                <div 
                    className="lg:hidden fixed inset-0 bg-black opacity-50 z-30"
                    onClick={() => setIsSidebarOpen(false)}
                ></div>
            )}
        </div>
    );
};

// Main App component
const App: React.FC = () => {
  return (
    <HashRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
              <Routes>
                  <Route path="/login" element={<Login />} />
                  <Route element={<ProtectedLayout />}>
                      <Route index element={<Dashboard />} />
                      <Route path="users" element={<Users />} />
                      <Route path="sponsors" element={<Sponsors />} />
                      <Route path="tasks" element={<Tasks />} />
                      <Route path="submissions" element={<Submissions />} />
                      <Route path="speakers" element={<Speakers />} />
                      <Route path="program" element={<Program />} />
                      <Route path="finance" element={<Finance />} />
                      <Route path="documents" element={<Documents />} />
                      <Route path="settings" element={<Settings />}>
                          <Route index element={<Navigate to="roles" replace />} />
                          <Route path="roles" element={<RoleManagement />} />
                          <Route path="email" element={<EmailSettings />} />
                          <Route path="zalo" element={<ZaloSettings />} />
                          <Route path="templates" element={<EmailTemplates />} />
                          <Route path="abitstore" element={<AbitstoreSettings />} /> {/* Add new route */}
                      </Route>
                  </Route>
                  <Route path="*" element={<NotFound />} />
              </Routes>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </HashRouter>
  );
};

export default App;