import { useAuth } from '../context/AuthContext';
import { useCallback } from 'react';

const PERMISSIONS = {
    add_session: ['super_admin'],
    delete_session: ['super_admin'],
    rename_session: ['super_admin'],
    manage_users: ['super_admin'],
    assign_chat: ['super_admin', 'supervisor'],
    view_all_chats: ['super_admin', 'supervisor'],
    send_message: ['super_admin', 'supervisor', 'agent'],
    toggle_ai: ['super_admin', 'supervisor'],
};

export function useRole() {
    const { user, roleLoaded } = useAuth();
    const role = user?.role || '';

    const canDo = useCallback((action) => {
        const allowed = PERMISSIONS[action];
        if (!allowed) return false;
        return allowed.includes(role);
    }, [role]);

    return {
        role,
        roleLoaded,
        isSuperAdmin: role === 'super_admin',
        isSupervisor: role === 'supervisor',
        isAgent: role === 'agent',
        canDo,
    };
}
