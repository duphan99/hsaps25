import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { Status, Task, Submission } from '../types';
import { Link } from 'react-router-dom';
import { useAuth } from '../App';

// Icons for stat cards
const StatAttendeesIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>;
const StatSponsorsIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>;
const StatTasksIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>;
const StatRevenueIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v.01M12 12h.01M12 12v.01M12 16v.01M12 16v1M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>;


// Helper function to format currency
const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
};

// Helper function to format date
const formatDate = (dateString?: string | null) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) {
      return 'Ngày không hợp lệ';
    }
    return date.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
};

const AccessDenied: React.FC = () => (
    <div>
        <h1 className="text-3xl font-bold text-red-600">Truy cập bị từ chối</h1>
        <p className="mt-2 text-gray-600">Bạn không có quyền xem trang này.</p>
    </div>
);

const Dashboard: React.FC = () => {
    const { hasPermission } = useAuth();
    const [stats, setStats] = useState({
        attendees: 0,
        sponsors: 0,
        tasks: 0,
        revenue: 0,
    });
    const [recentSubmissions, setRecentSubmissions] = useState<Partial<Submission>[]>([]);
    const [upcomingTasks, setUpcomingTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const fetchDashboardData = async () => {
            setLoading(true);
            setError(null);
            try {
                const [
                    attendeesCount,
                    sponsorsCount,
                    tasksCount,
                    revenueData,
                    submissionsData,
                    tasksData
                ] = await Promise.all([
                    supabase.from('submissions').select('id', { count: 'exact', head: true }).eq('status', Status.PAYMENT_CONFIRMED),
                    supabase.from('sponsors').select('id', { count: 'exact', head: true }).eq('status', Status.PAYMENT_CONFIRMED),
                    supabase.from('tasks').select('id', { count: 'exact', head: true }).neq('status', Status.COMPLETED),
                    supabase.from('finance_transactions').select('amount').eq('type', 'Thu'),
                    supabase.from('submissions').select('id, full_name, registration_time, status').order('registration_time', { ascending: false }).limit(5),
                    supabase.from('tasks').select('*, profiles(full_name, avatar)').neq('status', Status.COMPLETED).order('due_date', { ascending: true }).limit(5)
                ]);

                if (attendeesCount.error) throw new Error(`Attendees: ${attendeesCount.error.message}`);
                if (sponsorsCount.error) throw new Error(`Sponsors: ${sponsorsCount.error.message}`);
                if (tasksCount.error) throw new Error(`Tasks: ${tasksCount.error.message}`);
                if (revenueData.error) throw new Error(`Revenue: ${revenueData.error.message}`);
                if (submissionsData.error) throw new Error(`Submissions: ${submissionsData.error.message}`);
                if (tasksData.error) throw new Error(`Tasks Data: ${tasksData.error.message}`);

                const totalRevenue = revenueData.data?.reduce((sum, item) => sum + item.amount, 0) || 0;

                setStats({
                    attendees: attendeesCount.count ?? 0,
                    sponsors: sponsorsCount.count ?? 0,
                    tasks: tasksCount.count ?? 0,
                    revenue: totalRevenue,
                });
                
                setRecentSubmissions(submissionsData.data || []);
                setUpcomingTasks(tasksData.data as Task[] || []);

            } catch (err: any) {
                setError(err.message || "Đã xảy ra lỗi khi tải dữ liệu.");
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        
        if (hasPermission('dashboard:view')) {
            fetchDashboardData();
        } else {
            setLoading(false);
        }
    }, [hasPermission]);

    const renderStatusBadge = (status: Status) => {
        const statusMap: { [key in Status]?: string } = {
          [Status.APPROVED]: 'bg-green-100 text-green-800',
          [Status.PENDING]: 'bg-yellow-100 text-yellow-800',
          [Status.REJECTED]: 'bg-red-100 text-red-800',
          [Status.PAYMENT_CONFIRMED]: 'bg-blue-100 text-blue-800',
          [Status.PAYMENT_PENDING]: 'bg-orange-100 text-orange-800'
        };
        return (
          <span className={`px-2 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full ${statusMap[status] || 'bg-gray-100 text-gray-800'}`}>
            {status}
          </span>
        );
    };

    if (!hasPermission('dashboard:view')) {
        return <AccessDenied />;
    }

    if (loading) {
        return <div>Đang tải dữ liệu bảng điều khiển...</div>;
    }

    if (error) {
        return <div className="text-red-500">Lỗi: {error}</div>;
    }

    return (
        <div>
            <h1 className="text-3xl font-bold text-gray-800">Bảng điều khiển</h1>
            <p className="mt-2 text-gray-600">Tổng quan về sự kiện HSAPS 2025.</p>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mt-6">
                <div className="bg-white p-6 rounded-lg shadow flex items-center justify-between bg-gradient-to-br from-blue-500 to-blue-600 text-white">
                    <div>
                        <h3 className="font-medium opacity-80">Người tham dự</h3>
                        <p className="text-4xl font-bold mt-1">{stats.attendees}</p>
                    </div>
                    <div className="bg-white bg-opacity-20 p-3 rounded-full"><StatAttendeesIcon /></div>
                </div>
                 <div className="bg-white p-6 rounded-lg shadow flex items-center justify-between bg-gradient-to-br from-green-500 to-green-600 text-white">
                    <div>
                        <h3 className="font-medium opacity-80">Nhà tài trợ</h3>
                        <p className="text-4xl font-bold mt-1">{stats.sponsors}</p>
                    </div>
                    <div className="bg-white bg-opacity-20 p-3 rounded-full"><StatSponsorsIcon /></div>
                </div>
                 <div className="bg-white p-6 rounded-lg shadow flex items-center justify-between bg-gradient-to-br from-yellow-500 to-yellow-600 text-white">
                    <div>
                        <h3 className="font-medium opacity-80">Công việc tồn đọng</h3>
                        <p className="text-4xl font-bold mt-1">{stats.tasks}</p>
                    </div>
                    <div className="bg-white bg-opacity-20 p-3 rounded-full"><StatTasksIcon /></div>
                </div>
                 <div className="bg-white p-6 rounded-lg shadow flex items-center justify-between bg-gradient-to-br from-primary to-primary-dark text-white">
                    <div>
                        <h3 className="font-medium opacity-80">Doanh thu</h3>
                        <p className="text-4xl font-bold mt-1">{formatCurrency(stats.revenue)}</p>
                    </div>
                    <div className="bg-white bg-opacity-20 p-3 rounded-full"><StatRevenueIcon /></div>
                </div>
            </div>

            {/* Recent Activities */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
                {/* Recent Submissions */}
                <div className="bg-white p-6 rounded-lg shadow">
                    <h3 className="text-lg font-semibold text-gray-800 mb-4">Đăng ký gần đây</h3>
                    <div className="space-y-4">
                        {recentSubmissions.length > 0 ? recentSubmissions.map(sub => (
                            <div key={sub.id} className="flex justify-between items-center">
                                <div>
                                    <p className="font-medium text-gray-700">{sub.full_name}</p>
                                    <p className="text-sm text-gray-500">{formatDate(sub.registration_time)}</p>
                                </div>
                                {renderStatusBadge(sub.status!)}
                            </div>
                        )) : <p className="text-sm text-gray-500">Chưa có đăng ký nào.</p>}
                    </div>
                    <Link to="/submissions" className="text-primary hover:underline mt-4 inline-block text-sm font-semibold">Xem tất cả</Link>
                </div>

                {/* Upcoming Tasks */}
                <div className="bg-white p-6 rounded-lg shadow">
                    <h3 className="text-lg font-semibold text-gray-800 mb-4">Công việc sắp tới</h3>
                     <div className="space-y-4">
                        {upcomingTasks.length > 0 ? upcomingTasks.map(task => (
                            <div key={task.id} className="flex justify-between items-center">
                                <div>
                                    <p className="font-medium text-gray-700">{task.title}</p>
                                    <p className="text-sm text-gray-500">Hạn: {formatDate(task.due_date)} - {task.profiles?.full_name || 'Chưa giao'}</p>
                                </div>
                                <span className="text-xs font-semibold text-red-600">Sắp hết hạn</span>
                            </div>
                        )) : <p className="text-sm text-gray-500">Không có công việc nào sắp hết hạn.</p>}
                    </div>
                    <Link to="/tasks" className="text-primary hover:underline mt-4 inline-block text-sm font-semibold">Xem tất cả</Link>
                </div>
            </div>
        </div>
    );
};

export default Dashboard;