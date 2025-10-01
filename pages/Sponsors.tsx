import React, { useState, useEffect, useMemo } from 'react';
import { supabase, uploadFileToStorage } from '../supabaseClient';
import { Sponsor, Status } from '../types';
import { useAuth } from '../App';

// Helper to format currency
const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
};

const AccessDenied: React.FC = () => (
    <div>
        <h1 className="text-3xl font-bold text-red-600">Truy cập bị từ chối</h1>
        <p className="mt-2 text-gray-600">Bạn không có quyền xem trang này.</p>
    </div>
);

const Sponsors: React.FC = () => {
    const { notifyAdmins, hasPermission } = useAuth();
    const [sponsors, setSponsors] = useState<Sponsor[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingSponsor, setEditingSponsor] = useState<Partial<Sponsor>>({});
    const [isNew, setIsNew] = useState(false);
    
    const [sponsorToDelete, setSponsorToDelete] = useState<Sponsor | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState<'All' | Status>('All');

    useEffect(() => {
        if (hasPermission('sponsors:view')) {
            fetchSponsors();
        } else {
            setLoading(false);
        }
    }, [hasPermission]);

    const fetchSponsors = async () => {
        setLoading(true);
        setError(null);
        const { data, error } = await supabase
            .from('sponsors')
            .select('*')
            .order('name', { ascending: true });

        if (error) {
            setError('Lỗi khi tải danh sách nhà tài trợ: ' + error.message);
        } else {
            setSponsors(data || []);
        }
        setLoading(false);
    };

    const openModal = (sponsor: Partial<Sponsor> | null = null) => {
        const canPerformAction = sponsor ? hasPermission('sponsors:edit') : hasPermission('sponsors:create');
        if (!canPerformAction) {
            alert("Bạn không có quyền thực hiện hành động này.");
            return;
        }

        if (sponsor) {
            setIsNew(false);
            setEditingSponsor(sponsor);
        } else {
            setIsNew(true);
            setEditingSponsor({
                name: '',
                sponsorship_package: 'Đồng',
                status: Status.PENDING,
                amount: 0,
                location: '',
            });
        }
        setIsModalOpen(true);
    };

    const closeModal = () => {
        setIsModalOpen(false);
        setEditingSponsor({});
        setSponsorToDelete(null);
        setError(null);
    };

    const handleSave = async () => {
        const permissionToCheck = isNew ? 'sponsors:create' : 'sponsors:edit';
        if (!hasPermission(permissionToCheck)) {
            setError("Bạn không có quyền thực hiện hành động này.");
            return;
        }
        if (!editingSponsor.name) {
            setError("Tên nhà tài trợ không được để trống.");
            return;
        }
        setLoading(true);
        setError(null);

        const sponsorData = { ...editingSponsor };
        const originalSponsor = isNew ? null : sponsors.find(s => s.id === editingSponsor.id);
        if (isNew) {
            delete sponsorData.id;
        }

        try {
            const { error } = isNew
                ? await supabase.from('sponsors').insert([sponsorData])
                : await supabase.from('sponsors').update(sponsorData).eq('id', editingSponsor.id!);

            if (error) throw error;
            
            if (editingSponsor.status === Status.PAYMENT_CONFIRMED && (!originalSponsor || originalSponsor.status !== Status.PAYMENT_CONFIRMED)) {
                await notifyAdmins(`Nhà tài trợ "${editingSponsor.name}" đã xác nhận thanh toán.`, '/sponsors');
            }
            
            fetchSponsors();
            closeModal();
        } catch (err: any) {
            setError('Lỗi khi lưu thông tin: ' + (err.message || 'Đã xảy ra lỗi.'));
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = (sponsor: Sponsor) => {
        if (!hasPermission('sponsors:delete')) {
            alert("Bạn không có quyền thực hiện hành động này.");
            return;
        }
        setSponsorToDelete(sponsor);
    };

    const confirmDelete = async () => {
        if (!sponsorToDelete || !hasPermission('sponsors:delete')) return;
        const { error } = await supabase.from('sponsors').delete().eq('id', sponsorToDelete.id);
        if (error) {
            setError('Lỗi khi xóa nhà tài trợ: ' + error.message);
        } else {
            setSponsors(sponsors.filter(s => s.id !== sponsorToDelete.id));
            setSponsorToDelete(null);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setEditingSponsor(prev => ({ ...prev, [name]: value }));
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setIsUploading(true);
            setError(null);
            const publicUrl = await uploadFileToStorage(file, 'event_assets', 'sponsors_logos');
            if (publicUrl) {
                setEditingSponsor(prev => ({ ...prev, logo_url: publicUrl }));
            } else {
                setError("Tải logo lên thất bại. Vui lòng thử lại.");
            }
            setIsUploading(false);
        }
    };

    const renderStatusBadge = (status: Status) => {
        const statusMap = {
          [Status.APPROVED]: 'bg-green-100 text-green-800',
          [Status.PENDING]: 'bg-yellow-100 text-yellow-800',
          [Status.REJECTED]: 'bg-red-100 text-red-800',
          [Status.PAYMENT_CONFIRMED]: 'bg-blue-100 text-blue-800',
          [Status.PAYMENT_PENDING]: 'bg-orange-100 text-orange-800'
        };
        return (
          <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${statusMap[status] || 'bg-gray-100 text-gray-800'}`}>
            {status}
          </span>
        );
    };

    const filteredSponsors = useMemo(() => {
        return sponsors.filter(s => {
            const statusMatch = filterStatus === 'All' || s.status === filterStatus;
            const searchMatch = searchTerm === '' || 
                s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                s.contact_person.toLowerCase().includes(searchTerm.toLowerCase());
            return statusMatch && searchMatch;
        });
    }, [sponsors, searchTerm, filterStatus]);

    if (!hasPermission('sponsors:view')) {
        return <AccessDenied />;
    }

    return (
        <div>
            <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 mb-6">
                <div>
                    <h1 className="text-3xl font-bold text-gray-800">Quản lý Nhà tài trợ</h1>
                    <p className="mt-2 text-gray-600">Theo dõi, thêm mới và quản lý các nhà tài trợ cho sự kiện.</p>
                </div>
                {hasPermission('sponsors:create') && (
                    <button onClick={() => openModal()} className="px-4 py-2 bg-primary text-white font-semibold rounded-lg hover:bg-primary-dark transition-colors w-full md:w-auto">
                        + Thêm Nhà tài trợ
                    </button>
                )}
            </div>
            
            {/* Filters */}
            <div className="flex flex-col md:flex-row gap-4 md:space-x-4 mb-4">
                <input
                    type="text"
                    placeholder="Tìm theo tên, người liên hệ..."
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="w-full md:w-1/3 px-4 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <select 
                    value={filterStatus} 
                    onChange={e => setFilterStatus(e.target.value as 'All' | Status)}
                    className="w-full md:w-auto px-4 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                    <option value="All">Tất cả trạng thái</option>
                    {Object.values(Status).filter(s=>s.startsWith("Đã") || s.startsWith("Chờ") || s.startsWith("Từ chối")).map(s => <option key={s} value={s}>{s}</option>)}
                </select>
            </div>
            
            <div className="bg-white shadow rounded-lg overflow-x-auto">
                {loading && <p className="p-4">Đang tải...</p>}
                {error && !isModalOpen && <p className="p-4 text-red-500">{error}</p>}
                {!loading && filteredSponsors.length === 0 && <p className="p-4">Không có nhà tài trợ nào.</p>}
                {!loading && filteredSponsors.length > 0 && (
                    <table className="min-w-full divide-y divide-gray-200 responsive-table">
                        <thead className="bg-gray-50">
                            <tr>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Nhà tài trợ</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Gói tài trợ</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Vị trí</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Số tiền</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Trạng thái</th>
                                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Hành động</th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200 lg:divide-y-0">
                            {filteredSponsors.map(s => (
                                <tr key={s.id}>
                                    <td data-label="Nhà tài trợ" className="px-6 py-4 whitespace-nowrap">
                                        <div className="flex items-center">
                                            <div className="flex-shrink-0 h-10 w-10">
                                                <img className="h-10 w-10 rounded-full object-contain" src={s.logo_url || `https://i.pravatar.cc/150?u=${s.id}`} alt={s.name} />
                                            </div>
                                            <div className="ml-4">
                                                <div className="text-sm font-medium text-gray-900">{s.name}</div>
                                                <div className="text-sm text-gray-500">{s.contact_person}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td data-label="Gói tài trợ" className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{s.sponsorship_package}</td>
                                    <td data-label="Vị trí" className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{s.location || <span className="text-gray-400">Chưa có</span>}</td>
                                    <td data-label="Số tiền" className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-gray-800">{formatCurrency(s.amount)}</td>
                                    <td data-label="Trạng thái" className="px-6 py-4 whitespace-nowrap">{renderStatusBadge(s.status)}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium actions-cell">
                                        {hasPermission('sponsors:edit') && <button onClick={() => openModal(s)} className="text-primary hover:text-primary-dark mr-4">Sửa</button>}
                                        {hasPermission('sponsors:delete') && <button onClick={() => handleDelete(s)} className="text-red-600 hover:text-red-800">Xoá</button>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {isModalOpen && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-full max-w-2xl m-4 max-h-[90vh] overflow-y-auto">
                        <h2 className="text-2xl font-bold mb-4">{isNew ? 'Thêm nhà tài trợ' : 'Chỉnh sửa thông tin'}</h2>
                        {error && <p className="mb-4 text-red-500">{error}</p>}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700">Logo</label>
                                <input type="file" accept="image/*" onChange={handleFileChange} className="mt-1 text-sm"/>
                                {isUploading && <p className="text-xs text-primary">Đang tải lên...</p>}
                                {editingSponsor.logo_url && <img src={editingSponsor.logo_url} alt="Logo" className="w-24 h-24 object-contain mt-2"/>}
                            </div>
                             <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700">Tên nhà tài trợ</label>
                                    <input type="text" name="name" value={editingSponsor.name || ''} onChange={handleChange} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm"/>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700">Người liên hệ</label>
                                    <input type="text" name="contact_person" value={editingSponsor.contact_person || ''} onChange={handleChange} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm"/>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700">Email</label>
                                <input type="email" name="email" value={editingSponsor.email || ''} onChange={handleChange} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm"/>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700">Điện thoại</label>
                                <input type="text" name="phone" value={editingSponsor.phone || ''} onChange={handleChange} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm"/>
                            </div>
                             <div>
                                <label className="block text-sm font-medium text-gray-700">Gói tài trợ</label>
                                <select name="sponsorship_package" value={editingSponsor.sponsorship_package || ''} onChange={handleChange} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm">
                                    <option>Kim cương</option>
                                    <option>Vàng</option>
                                    <option>Bạc</option>
                                    <option>Đồng</option>
                                    <option>Khác</option>
                                </select>
                            </div>
                             <div>
                                <label className="block text-sm font-medium text-gray-700">Vị trí gian hàng</label>
                                <input type="text" name="location" placeholder="VD: A1, B2..." value={editingSponsor.location || ''} onChange={handleChange} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm"/>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700">Số tiền (VND)</label>
                                <input type="number" name="amount" value={String(editingSponsor.amount || 0)} onChange={handleChange} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm"/>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700">Trạng thái</label>
                                <select name="status" value={editingSponsor.status || ''} onChange={handleChange} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm">
                                    {Object.values(Status).filter(s=>s.startsWith("Đã") || s.startsWith("Chờ") || s.startsWith("Từ chối")).map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                            </div>
                            <div className="md:col-span-2">
                                <label className="block text-sm font-medium text-gray-700">Ghi chú</label>
                                <textarea name="notes" value={editingSponsor.notes || ''} onChange={handleChange} rows={3} className="mt-1 block w-full border-gray-300 rounded-md shadow-sm"/>
                            </div>
                        </div>
                        <div className="mt-6 flex justify-end space-x-3">
                            <button onClick={closeModal} className="px-4 py-2 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300">Hủy</button>
                            <button onClick={handleSave} disabled={loading || isUploading} className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-dark disabled:opacity-50">
                                {loading ? 'Đang lưu...' : 'Lưu'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {sponsorToDelete && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-full max-w-md m-4">
                        <h2 className="text-2xl font-bold mb-4">Xác nhận xóa</h2>
                        <p>Bạn có chắc chắn muốn xóa nhà tài trợ <span className="font-semibold">{sponsorToDelete.name}</span>?</p>
                        <div className="mt-6 flex justify-end space-x-3">
                            <button onClick={() => setSponsorToDelete(null)} className="px-4 py-2 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300">Hủy</button>
                            <button onClick={confirmDelete} className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700">Xóa</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Sponsors;