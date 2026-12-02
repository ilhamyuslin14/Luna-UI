import React, { useState } from 'react';
import LunaAnalytic from './LunaAnalytic.jsx';
import JobSeekerAnalytic from './JobSeekerAnalytic.jsx';
import '../../../css/analytic/analytic.css';

export default function AnalyticsDashboard({ navigate }) {
  const [activeTab, setActiveTab] = useState('recruiter'); // 'recruiter' | 'jobseeker'

  return (
    <div className="luna-analytic-layout">
      {/* Sidebar Navigasi Kiri */}
      <aside className="luna-analytic-sidebar">
        <div className="luna-sidebar-brand">
          <div className="luna-brand-title">
            <div className="luna-brand-icon">L</div>
            <div>
              <div className="luna-brand-name">Luna Analytics</div>
              <div className="luna-brand-sub">Platform Intelligence</div>
            </div>
          </div>
          <span className="luna-analytic-badge-prod" style={{ fontSize: '9px', padding: '2px 6px' }}>PROD</span>
        </div>

        <nav className="luna-sidebar-nav">
          <div className="luna-sidebar-section-title">Modul Analitik</div>

          {/* 1. Recruiter Persona Analytics */}
          <button
            type="button"
            className={`luna-sidebar-item ${activeTab === 'recruiter' ? 'active' : ''}`}
            onClick={() => setActiveTab('recruiter')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
              <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
            </svg>
            <span>Recruiter Analytics</span>
          </button>

          {/* 2. Job Seeker Analytics */}
          <button
            type="button"
            className={`luna-sidebar-item ${activeTab === 'jobseeker' ? 'active' : ''}`}
            onClick={() => setActiveTab('jobseeker')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
            <span>Job Seeker Analytics</span>
            <span className="luna-sidebar-badge">Baru</span>
          </button>
        </nav>

        {/* Footer Tombol Kembali */}
        <div className="luna-sidebar-footer">
          <button
            type="button"
            className="luna-sidebar-btn-back"
            onClick={() => navigate && navigate('beranda')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12"/>
              <polyline points="12 19 5 12 12 5"/>
            </svg>
            <span>Kembali ke Aplikasi</span>
          </button>
        </div>
      </aside>

      {/* Konten Analitik Utama */}
      <main className="luna-analytic-main-content">
        {activeTab === 'recruiter' && <LunaAnalytic navigate={navigate} isEmbedded={true} />}
        {activeTab === 'jobseeker' && <JobSeekerAnalytic />}
      </main>
    </div>
  );
}
