import { useNavigate } from 'react-router-dom';
import { HiArrowLeft } from 'react-icons/hi2';

/**
 * PageHeader — A smart, context-aware header for nested pages.
 *
 * DESIGN RULE: Never use navigate(-1). It relies on browser history which is
 * unreliable and can send users back to the login screen or external pages.
 * Instead, always use an explicit `backPath` so navigation is deterministic.
 *
 * @param {string}  title       — Page title displayed at the top.
 * @param {string}  [subtitle]  — Optional subtitle / description below the title.
 * @param {string}  [backPath]  — Explicit path for the back button (e.g., "/").
 *                                 If omitted, no back button is rendered (root-level pages).
 * @param {Array}   [breadcrumbs] — Optional array of { label, path } for breadcrumb trail.
 * @param {React.ReactNode} [actions] — Optional right-side slot for action buttons.
 */
export default function PageHeader({ title, subtitle, backPath, breadcrumbs, actions }) {
    const navigate = useNavigate();

    return (
        <header
            style={{
                padding: '16px 24px',
                borderBottom: '1px solid var(--border-color, #2a3942)',
                background: 'var(--bg-secondary, #202c33)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                position: 'sticky',
                top: 0,
                zIndex: 100,
                gap: 12,
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                {/* Back button — only rendered when backPath is explicitly provided */}
                {backPath && (
                    <button
                        onClick={() => navigate(backPath)}
                        title="Kembali"
                        style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#8696a0',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: 6,
                            borderRadius: 8,
                            transition: 'all 0.2s',
                            flexShrink: 0,
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'var(--bg-contact-hover, #1f2c33)';
                            e.currentTarget.style.color = '#e9edef';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'transparent';
                            e.currentTarget.style.color = '#8696a0';
                        }}
                    >
                        <HiArrowLeft size={20} />
                    </button>
                )}

                <div style={{ minWidth: 0 }}>
                    {/* Breadcrumbs — optional navigation trail */}
                    {breadcrumbs && breadcrumbs.length > 0 && (
                        <nav style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                            {breadcrumbs.map((crumb, i) => (
                                <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    {i > 0 && (
                                        <span style={{ color: '#3b4a54', fontSize: 11 }}>›</span>
                                    )}
                                    {crumb.path ? (
                                        <button
                                            onClick={() => navigate(crumb.path)}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: '#8696a0',
                                                cursor: 'pointer',
                                                fontSize: 11,
                                                fontWeight: 500,
                                                padding: 0,
                                                transition: 'color 0.15s',
                                            }}
                                            onMouseEnter={(e) => e.currentTarget.style.color = '#00a884'}
                                            onMouseLeave={(e) => e.currentTarget.style.color = '#8696a0'}
                                        >
                                            {crumb.label}
                                        </button>
                                    ) : (
                                        <span style={{ color: '#e9edef', fontSize: 11, fontWeight: 500 }}>
                                            {crumb.label}
                                        </span>
                                    )}
                                </span>
                            ))}
                        </nav>
                    )}

                    <h1 style={{
                        color: '#e9edef',
                        fontSize: 18,
                        fontWeight: 700,
                        margin: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                    }}>
                        {title}
                    </h1>
                    {subtitle && (
                        <p style={{ color: '#8696a0', fontSize: 12, marginTop: 2, margin: 0 }}>
                            {subtitle}
                        </p>
                    )}
                </div>
            </div>

            {/* Right-side action slot */}
            {actions && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                    {actions}
                </div>
            )}
        </header>
    );
}
