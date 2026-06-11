import { useState } from 'react';
import { HiOutlineXMark, HiOutlineCheckCircle } from 'react-icons/hi2';
import { BsWhatsapp } from 'react-icons/bs';

export default function QRModal({ qrData, onClose, onSubmit, isCreating, modalStatus }) {
    const [name, setName] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onSubmit(name.trim());
    };

    // Connected success state
    if (modalStatus === 'connected') {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-up">
                <div className="bg-dark-800 border border-dark-600 rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
                    <div className="p-8 text-center">
                        <div className="w-16 h-16 rounded-2xl bg-accent/20 flex items-center justify-center mx-auto mb-4">
                            <HiOutlineCheckCircle className="text-accent text-4xl" />
                        </div>
                        <h3 className="text-lg font-bold text-white mb-1">Connected!</h3>
                        <p className="text-sm text-dark-200">WhatsApp session is now active</p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-up">
            <div className="bg-dark-800 border border-dark-600 rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-dark-600">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-accent/20 flex items-center justify-center">
                            <BsWhatsapp className="text-accent text-sm" />
                        </div>
                        <h3 className="text-base font-bold text-white">
                            {qrData ? 'Scan QR Code' : 'Add WhatsApp Number'}
                        </h3>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 rounded-lg hover:bg-dark-600 text-dark-300 hover:text-white transition-colors"
                    >
                        <HiOutlineXMark className="text-lg" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5">
                    {!qrData && modalStatus !== 'scanning' ? (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-dark-200 mb-1.5 uppercase tracking-wider">
                                    Session Name
                                </label>
                                <input
                                    type="text"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="e.g. WA Layanan A"
                                    autoFocus
                                    className="w-full px-4 py-3 rounded-xl bg-dark-700 border border-dark-600 text-sm text-white placeholder-dark-400 outline-none focus:border-accent/50 transition-colors"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={!name.trim() || isCreating}
                                className="w-full py-3 rounded-xl bg-accent hover:bg-accent-dark disabled:bg-dark-600 disabled:cursor-not-allowed text-white text-sm font-semibold transition-all duration-150 shadow-lg shadow-accent/20"
                            >
                                {isCreating ? 'Creating...' : 'Create & Show QR'}
                            </button>
                        </form>
                    ) : qrData ? (
                        <div className="text-center space-y-4">
                            <div className="bg-white p-4 rounded-2xl inline-block mx-auto">
                                <img src={qrData} alt="QR Code" width={220} height={220} className="rounded-lg" />
                            </div>
                            <div>
                                <p className="text-sm text-dark-100 font-medium">Scan with WhatsApp</p>
                                <p className="text-xs text-dark-300 mt-1">Open WhatsApp → Settings → Linked Devices → Link a Device</p>
                            </div>
                            <div className="flex items-center justify-center gap-2">
                                <div className="w-2 h-2 rounded-full bg-warning animate-pulse" />
                                <span className="text-xs text-warning font-medium">Waiting for scan...</span>
                            </div>
                        </div>
                    ) : (
                        /* Waiting for QR to arrive from server */
                        <div className="text-center py-6 space-y-4">
                            <div className="w-16 h-16 rounded-2xl bg-dark-700 flex items-center justify-center mx-auto">
                                <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                            </div>
                            <div>
                                <p className="text-sm text-dark-100 font-medium">Generating QR Code...</p>
                                <p className="text-xs text-dark-300 mt-1">Please wait, connecting to WhatsApp servers</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
