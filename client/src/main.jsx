import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ClerkProvider, SignIn, SignUp } from '@clerk/clerk-react';
import { AuthProvider } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import PublicRoute from './components/PublicRoute.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import UserManagement from './pages/UserManagement.jsx';
import AuditLog from './pages/AuditLog.jsx';
import CannedResponses from './pages/CannedResponses.jsx';
import Settings from './pages/Settings.jsx';
import MonitoringPanel from './pages/MonitoringPanel.jsx';
import ExecutiveDashboard from './pages/ExecutiveDashboard.jsx';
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
        // Hide "Sign up" link — this is an invite-only enterprise tool
        footerActionLink: { display: 'none' },
        footerActionText: { display: 'none' },
        footer: { display: 'none' },
    },
};

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <ClerkProvider
            publishableKey={clerkPubKey}
            afterSignInUrl="/"
            afterSignUpUrl="/"
            signInUrl="/login"
            signUpUrl="/sign-up"
            appearance={{
                organizationSwitcher: { hidePersonal: true },
            }}
        >
            <BrowserRouter>
                <AuthProvider>
                    <ErrorBoundary>
                        <Routes>
                            <Route path="/login/*" element={
                                <PublicRoute>
                                    <div className="h-screen w-full flex items-center justify-center bg-[#111B21] px-4">
                                        <div className="w-full max-w-md flex flex-col items-center gap-6">
                                            <h1 className="text-3xl font-bold text-[#E9EDEF] text-center">
                                                Welcome to CS HUB
                                            </h1>
                                            <SignIn
                                                appearance={clerkAppearance}
                                                routing="path"
                                                path="/login"
                                                signUpUrl={undefined}
                                            />
                                        </div>
                                    </div>
                                </PublicRoute>
                            } />
                            <Route path="/sign-up/*" element={
                                <PublicRoute>
                                    <div className="h-screen w-full flex items-center justify-center bg-[#111B21] px-4">
                                        <div className="w-full max-w-md flex flex-col items-center gap-6">
                                            <h1 className="text-3xl font-bold text-[#E9EDEF] text-center">
                                                Join CS HUB
                                            </h1>
                                            <p className="text-sm text-[#8696a0] text-center">
                                                Anda telah diundang. Silakan daftar untuk melanjutkan.
                                            </p>
                                            <SignUp
                                                appearance={clerkAppearance}
                                                routing="path"
                                                path="/sign-up"
                                                signInUrl="/login"
                                                afterSignUpUrl="/"
                                            />
                                        </div>
                                    </div>
                                </PublicRoute>
                            } />
                            <Route path="/users" element={
                                <ProtectedRoute>
                                    <ErrorBoundary>
                                        <UserManagement />
                                    </ErrorBoundary>
                                </ProtectedRoute>
                            } />
                            <Route path="/audit-logs" element={
                                <ProtectedRoute>
                                    <ErrorBoundary>
                                        <AuditLog />
                                    </ErrorBoundary>
                                </ProtectedRoute>
                            } />
                            <Route path="/canned-responses" element={
                                <ProtectedRoute>
                                    <ErrorBoundary>
                                        <CannedResponses />
                                    </ErrorBoundary>
                                </ProtectedRoute>
                            } />
                            <Route path="/settings" element={
                                <ProtectedRoute>
                                    <ErrorBoundary>
                                        <Settings />
                                    </ErrorBoundary>
                                </ProtectedRoute>
                            } />
                            <Route path="/monitoring" element={
                                <ProtectedRoute allowedRoles={['super_admin', 'supervisor']}>
                                    <ErrorBoundary>
                                        <MonitoringPanel />
                                    </ErrorBoundary>
                                </ProtectedRoute>
                            } />
                            <Route path="/executive-dashboard" element={
                                <ProtectedRoute allowedRoles={['super_admin', 'supervisor']}>
                                    <ErrorBoundary>
                                        <ExecutiveDashboard />
                                    </ErrorBoundary>
                                </ProtectedRoute>
                            } />
                            <Route path="/*" element={
                                <ProtectedRoute>
                                    <ErrorBoundary>
                                        <App />
                                    </ErrorBoundary>
                                </ProtectedRoute>
                            } />
                        </Routes>
                    </ErrorBoundary>
                </AuthProvider>
            </BrowserRouter>
        </ClerkProvider>
    </React.StrictMode>
);
