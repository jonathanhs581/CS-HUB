import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ClerkProvider, SignIn } from '@clerk/clerk-react';
import { AuthProvider } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import PublicRoute from './components/PublicRoute.jsx';
import UserManagement from './pages/UserManagement.jsx';
import AuditLog from './pages/AuditLog.jsx';
import CannedResponses from './pages/CannedResponses.jsx';
import Settings from './pages/Settings.jsx';
import MonitoringPanel from './pages/MonitoringPanel.jsx';
import App from './App.jsx';
import './index.css';

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const clerkAppearance = {
    variables: {
        colorPrimary: '#00A884',
        colorBackground: '#202C33',
        colorText: '#E9EDEF',
        colorInputBackground: '#2A3942',
        colorInputText: '#E9EDEF',
    },
    elements: {
        headerSubtitle: 'hidden',
    },
};

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <ClerkProvider publishableKey={clerkPubKey}>
            <BrowserRouter>
                <AuthProvider>
                    <Routes>
                        <Route path="/login" element={
                            <PublicRoute>
                                <div className="h-screen w-full flex items-center justify-center bg-[#111B21] px-4">
                                    <div className="w-full max-w-md flex flex-col items-center gap-6">
                                        <h1 className="text-3xl font-bold text-[#E9EDEF] text-center">
                                            Welcome to CS HUB
                                        </h1>
                                        <SignIn appearance={clerkAppearance} />
                                    </div>
                                </div>
                            </PublicRoute>
                        } />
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
        </ClerkProvider>
    </React.StrictMode>
);
