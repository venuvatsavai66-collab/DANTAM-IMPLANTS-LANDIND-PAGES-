const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
let PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname)));

// Ensure data directory and leads.json exist
const DATA_DIR = path.join(__dirname, 'data');
const LEADS_FILE = path.join(DATA_DIR, 'leads.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

if (!fs.existsSync(LEADS_FILE)) {
  fs.writeFileSync(LEADS_FILE, JSON.stringify([], null, 2), 'utf8');
}

// Helper functions for reading & writing leads
function getLeads() {
  try {
    const data = fs.readFileSync(LEADS_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Error reading leads file:', err);
    return [];
  }
}

function saveLead(lead) {
  const leads = getLeads();
  leads.unshift(lead); // newest first
  fs.writeFileSync(LEADS_FILE, JSON.stringify(leads, null, 2), 'utf8');
  return lead;
}

// ── API ENDPOINTS ──

// 1. GET /api/branches - Returns Hyderabad Dantam clinic locations
app.get('/api/branches', (req, res) => {
  const branches = [
    {
      id: 'jubilee-hills',
      name: 'Dantam Jubilee Hills',
      address: 'Road No. 36, Beside Peddamma Temple Metro Station, Jubilee Hills, Hyderabad',
      phone: '+91 91000 84001',
      timings: '9:00 AM - 8:30 PM (Open 7 Days)',
      features: ['iTero® 5D Scanner Center', 'Invisalign Certified Lab', 'VIP Lounge'],
      mapUrl: 'https://maps.google.com/?q=Jubilee+Hills+Hyderabad'
    },
    {
      id: 'banjara-hills',
      name: 'Dantam Banjara Hills',
      address: 'Road No. 12, Opposite City Center Mall, Banjara Hills, Hyderabad',
      phone: '+91 91000 84002',
      timings: '9:00 AM - 8:30 PM',
      features: ['MDS Orthodontists On-Site', 'ClinCheck 3D Suite', 'Sedation Dentistry'],
      mapUrl: 'https://maps.google.com/?q=Banjara+Hills+Hyderabad'
    },
    {
      id: 'gachibowli',
      name: 'Dantam Gachibowli (IT Corridor)',
      address: 'Financial District, Near Deloitte & Wipro Circle, Gachibowli, Hyderabad',
      phone: '+91 91000 84003',
      timings: '8:30 AM - 9:00 PM (Late Hours for Techies)',
      features: ['Express Weekend Appointments', 'Zero Wait Time iTero Scan'],
      mapUrl: 'https://maps.google.com/?q=Gachibowli+Hyderabad'
    },
    {
      id: 'madhapur',
      name: 'Dantam Madhapur',
      address: 'Near Durgam Cheruvu Metro Station, Hitech City Main Rd, Madhapur, Hyderabad',
      phone: '+91 91000 84004',
      timings: '9:00 AM - 8:30 PM',
      features: ['College Student Consultation Desk', 'Invisalign Specialist Desk'],
      mapUrl: 'https://maps.google.com/?q=Madhapur+Hyderabad'
    },
    {
      id: 'kukatpally',
      name: 'Dantam Kukatpally (KPHB)',
      address: 'Phase 1, Opposite Forum Sujana Mall, KPHB Colony, Hyderabad',
      phone: '+91 91000 84005',
      timings: '9:00 AM - 8:30 PM',
      features: ['Family Orthodontic Center', 'Free 3D Smile Assessment'],
      mapUrl: 'https://maps.google.com/?q=Kukatpally+Hyderabad'
    },
    {
      id: 'secunderabad',
      name: 'Dantam Secunderabad',
      address: 'PG Road, Near Paradise Circle, Secunderabad, Hyderabad',
      phone: '+91 91000 84006',
      timings: '9:00 AM - 8:30 PM',
      features: ['Senior Orthodontic Specialist Desk', 'Full Cosmetic Smile Suite'],
      mapUrl: 'https://maps.google.com/?q=Secunderabad+Hyderabad'
    }
  ];
  return res.json({ success: true, count: branches.length, data: branches });
});

// 2. POST /api/book-assessment - Lead capture & 3D scan booking
app.post('/api/book-assessment', (req, res) => {
  const { name, phone, email, branch, persona, preferredDate, alignerType, notes } = req.body;

  if (!name || !phone) {
    return res.status(400).json({
      success: false,
      message: 'Please provide full name and phone number.'
    });
  }

  const cleanPhone = phone.replace(/\D/g, '');
  if (cleanPhone.length < 10) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid 10-digit mobile number.'
    });
  }

  const leadId = 'DAN-INV-' + Math.floor(100000 + Math.random() * 900000);
  const newLead = {
    leadId,
    name: name.trim(),
    phone: cleanPhone,
    email: email ? email.trim() : 'Not provided',
    branch: branch || 'Jubilee Hills',
    persona: persona || 'Working Professional',
    preferredDate: preferredDate || 'Flexible / Next Available',
    alignerType: alignerType || 'Invisalign / Clear Aligner Assessment',
    notes: notes || '',
    createdAt: new Date().toISOString(),
    status: 'Confirmed - Free 3D Scan Assigned'
  };

  saveLead(newLead);

  console.log(`[LEAD CAPTURED] ID: ${leadId} | Name: ${name} | Phone: ${cleanPhone} | Branch: ${newLead.branch}`);

  return res.json({
    success: true,
    message: 'Your Free 3D Aligner Assessment has been scheduled!',
    leadId,
    summary: {
      name: newLead.name,
      branch: newLead.branch,
      preferredDate: newLead.preferredDate,
      perks: [
        'Free iTero® 5D Digital Aligner Impression (Worth ₹3,500)',
        'Free ClinCheck® 3D Outcome Video Preview',
        'Certified Orthodontist Consultation'
      ]
    }
  });
});

// 3. POST /api/assess-candidate - Interactive Aligner Suitability Checker
app.post('/api/assess-candidate', (req, res) => {
  const { concern, ageGroup, timelineGoal, wearCommitment } = req.body;

  let suitabilityScore = 92;
  let recommendedPackage = 'Invisalign Comprehensive®';
  let estimatedMonths = '8 - 14 Months';
  let badge = 'Excellent Candidate';
  let breakdown = [];

  if (concern === 'gaps' || concern === 'minor-crowding') {
    suitabilityScore = 96;
    recommendedPackage = 'Dantam Express / Invisalign Lite®';
    estimatedMonths = '4 - 8 Months';
    breakdown.push('Ideal candidate for fast-track clear aligner treatment.');
  } else if (concern === 'overbite' || concern === 'severe-crowding') {
    suitabilityScore = 90;
    recommendedPackage = 'Invisalign Comprehensive® SmartTrack';
    estimatedMonths = '10 - 16 Months';
    breakdown.push('Capable of correcting complex bite and crowding without metal wires.');
  }

  if (wearCommitment === '20-22-hours') {
    suitabilityScore += 3;
    breakdown.push('Great discipline! Wearing aligners 20-22 hours daily guarantees maximum velocity.');
  } else if (wearCommitment === 'less-than-18') {
    suitabilityScore -= 8;
    breakdown.push('Note: Wearing aligners under 18 hours daily may extend your treatment duration.');
  }

  return res.json({
    success: true,
    result: {
      score: Math.min(suitabilityScore, 99),
      badge,
      recommendedPackage,
      estimatedMonths,
      keyHighlights: breakdown,
      nextStepMessage: 'Book your free iTero 3D Scan to preview your simulated smile result before starting!'
    }
  });
});

// 4. GET /api/admin/leads - Real-time Lead Dashboard API
app.get('/api/admin/leads', (req, res) => {
  const leads = getLeads();
  return res.json({
    success: true,
    totalLeads: leads.length,
    leads
  });
});

// ── ROOT CANAL TREATMENT (RCT) SPECIFIC API ENDPOINTS ──

// 5. POST /api/book-emergency-rct - Urgent Pain Relief & RCT Booking
app.post('/api/book-emergency-rct', (req, res) => {
  const { name, phone, email, branch, symptom, painLevel, preferredSitting, notes } = req.body;

  if (!name || !phone) {
    return res.status(400).json({
      success: false,
      message: 'Please provide your name and emergency contact phone number.'
    });
  }

  const cleanPhone = phone.replace(/\D/g, '');
  if (cleanPhone.length < 10) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid 10-digit mobile number for immediate callback.'
    });
  }

  const leadId = 'RCT-EMG-' + Math.floor(100000 + Math.random() * 900000);
  const newLead = {
    leadId,
    name: name.trim(),
    phone: cleanPhone,
    email: email ? email.trim() : 'Not provided',
    branch: branch || 'Jubilee Hills (Central)',
    symptom: symptom || 'Severe Toothache / Pain',
    painLevel: painLevel || 'High (Need Immediate Relief)',
    preferredSitting: preferredSitting || 'Single Sitting RCT (If Eligible)',
    notes: notes || '',
    serviceType: 'Painless Laser Root Canal Treatment',
    createdAt: new Date().toISOString(),
    status: 'Priority Emergency Lead - On-Call Endodontist Notified'
  };

  saveLead(newLead);

  console.log(`[EMERGENCY RCT LEAD] ID: ${leadId} | Name: ${name} | Phone: ${cleanPhone} | Branch: ${newLead.branch} | Symptom: ${newLead.symptom}`);

  return res.json({
    success: true,
    message: 'Emergency Pain Relief slot reserved! Our Endodontist team is calling you now.',
    leadId,
    details: {
      name: newLead.name,
      branch: newLead.branch,
      assignedEndodontist: 'MDS Senior Root Canal Specialist',
      estimatedWaitTime: '< 10 Minutes Callback',
      perks: [
        'Priority Emergency Seat Reservation',
        '3D Digital X-Ray & Laser Microscopic Scan Included',
        '100% Painless Anesthesia Guarantee'
      ]
    }
  });
});

// Global error handlers
process.on('uncaughtException', (err) => {
  console.error('Server Uncaught Exception:', err.message);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection:', reason);
});

// Start Server with Automatic Port Retry Handler
function startServer(portToTry) {
  const server = app.listen(portToTry, () => {
    console.log(`====================================================`);
    console.log(`🚀 Dantam Invisalign Server running on port ${portToTry}`);
    console.log(`🔗 Frontend URL: http://localhost:${portToTry}/invisalign-aligners-hyderabad.html`);
    setInterval(() => {}, 60000); // Keep server event loop persistently active
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`Port ${portToTry} is in use, retrying on port ${portToTry + 1}...`);
      startServer(portToTry + 1);
    } else {
    }
  });
}

if (require.main === module) {
  startServer(PORT);
}

module.exports = app;
