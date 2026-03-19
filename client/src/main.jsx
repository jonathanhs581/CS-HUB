import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Login from './pages/Login.jsx';
import UserManagement from './pages/UserManagement.jsx';
import AuditLog from './pages/AuditLog.jsx';
import CannedResponses from './pages/CannedResponses.jsx';
import Settings from './pages/Settings.jsx';
import MonitoringPanel from './pages/MonitoringPanel.jsx';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <BrowserRouter>
            <AuthProvider>
                <Routes>
                    <Route path="/login" element={<Login />} />
                    <Route path="/users" element={
                        <ProtectedRoute>
                            <UserManagement />
                        </ProtectedRoute>
                    } />
                    <Route path="/audit-logs" element={
                        <ProtectedRoute>
                            <AuditLog />
                        </ProtectedRoute>
                    } />
                    <Route path="/canned-responses" element={
                        <ProtectedRoute>
                            <CannedResponses />
                        </ProtectedRoute>
                    } />
                    <Route path="/settings" element={
                        <ProtectedRoute>
                            <Settings />
                        </ProtectedRoute>
                    } />
                    <Route path="/monitoring" element={
                        <ProtectedRoute allowedRoles={['super_admin', 'supervisor']}>
                            <MonitoringPanel />
                        </ProtectedRoute>
                    } />
                    <Route path="/*" element={
                        <ProtectedRoute>
                            <App />
                        </ProtectedRoute>
                    } />
                </Routes>
            </AuthProvider>
        </BrowserRouter>
    </React.StrictMode>
);
