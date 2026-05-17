/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  Power, 
  MapPin, 
  Clock, 
  Droplets, 
  History, 
  AlertCircle, 
  LogOut, 
  ChevronRight,
  Zap,
  ZapOff,
  User as UserIcon,
  Timer,
  ChevronDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  onSnapshot, 
  collection, 
  doc, 
  updateDoc, 
  addDoc, 
  setDoc,
  getDocs,
  query,
  orderBy,
  limit,
  serverTimestamp,
  Timestamp,
  where
} from 'firebase/firestore';
import { onAuthStateChanged, User, signOut } from 'firebase/auth';
import { formatDistanceToNow, format } from 'date-fns';
import { db, auth, signInWithGoogle, handleFirestoreError, OperationType } from './lib/firebase';
import { calculatePumpDuration } from './services/geminiService';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---

interface Zone {
  id: string;
  name: string;
  status: 'ON' | 'OFF';
  lastUpdated: any; // Firestore Timestamp
  updatedBy: string;
  updatedByEmail: string;
}

interface StatusLog {
  id: string;
  status: 'ON' | 'OFF';
  timestamp: any;
  updatedByEmail: string;
}

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [selectedZone, setSelectedZone] = useState<Zone | null>(null);
  const [logs, setLogs] = useState<StatusLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [showPumpTimer, setShowPumpTimer] = useState(false);
  const [pumpAdvice, setPumpAdvice] = useState<string | null>(null);
  const [pumpLoading, setPumpLoading] = useState(false);

  // AI Inputs
  const [cropType, setCropType] = useState('Rice');
  const [area, setArea] = useState('1 Acre');
  const [soilType, setSoilType] = useState('Clay');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Seed Data if empty
  useEffect(() => {
    if (!user || loading) return;
    const seed = async () => {
      const q = collection(db, 'zones');
      const snapshot = await getDocs(q);
      if (snapshot.empty) {
        const initialZones = [
          { name: 'Kudapura-East (Transformer 1)', status: 'OFF', lastUpdated: serverTimestamp(), updatedBy: user.uid, updatedByEmail: user.email },
          { name: 'Kudapura-West (Transformer 2)', status: 'ON', lastUpdated: serverTimestamp(), updatedBy: user.uid, updatedByEmail: user.email },
          { name: 'Mylara-Main', status: 'OFF', lastUpdated: serverTimestamp(), updatedBy: user.uid, updatedByEmail: user.email },
        ];
        for (const z of initialZones) {
          await addDoc(collection(db, 'zones'), z);
        }
      }
    };
    seed();
  }, [user, loading]);

  // Fetch Zones
  useEffect(() => {
    if (!user) return;
    const q = collection(db, 'zones');
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const zonesData = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Zone));
      setZones(zonesData);
      
      // If we have a selected zone, update it in state too
      if (selectedZone) {
        const updated = zonesData.find(z => z.id === selectedZone.id);
        if (updated) setSelectedZone(updated);
      } else if (zonesData.length > 0) {
        setSelectedZone(zonesData[0]);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'zones');
    });
    return () => unsubscribe();
  }, [user]);

  // Fetch Logs for selected zone
  useEffect(() => {
    if (!user || !selectedZone) return;
    const q = query(
      collection(db, 'zones', selectedZone.id, 'logs'),
      orderBy('timestamp', 'desc'),
      limit(5)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setLogs(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as StatusLog)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `zones/${selectedZone.id}/logs`);
    });
    return () => unsubscribe();
  }, [user, selectedZone]);

  const togglePower = async () => {
    if (!selectedZone || !user) return;
    setIsUpdating(true);
    const newStatus = selectedZone.status === 'ON' ? 'OFF' : 'ON';
    
    try {
      const zoneRef = doc(db, 'zones', selectedZone.id);
      const updateData = {
        status: newStatus,
        lastUpdated: serverTimestamp(),
        updatedBy: user.uid,
        updatedByEmail: user.email || 'Anonymous'
      };
      
      await updateDoc(zoneRef, updateData);
      
      // Add Log
      await addDoc(collection(db, 'zones', selectedZone.id, 'logs'), {
        zoneId: selectedZone.id,
        status: newStatus,
        timestamp: serverTimestamp(),
        userId: user.uid,
        updatedByEmail: user.email || 'Anonymous'
      });
      
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `zones/${selectedZone.id}`);
    } finally {
      setIsUpdating(false);
    }
  };

  const getPumpAdvice = async () => {
    setPumpLoading(true);
    const advice = await calculatePumpDuration(cropType, area, soilType);
    setPumpAdvice(advice);
    setPumpLoading(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-dark-bg flex items-center justify-center p-4">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
          className="w-10 h-10 border-2 border-primary-green border-t-transparent rounded-full shadow-[0_0_15px_#00FF4155]"
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-dark-bg flex items-center justify-center p-4 font-sans selection:bg-primary-green selection:text-black">
        <div className="max-w-md w-full bg-sidebar-bg rounded-[40px] p-12 border border-white/10 shadow-2xl text-center space-y-10 relative overflow-hidden">
          {/* Background Glow */}
          <div className="absolute -top-20 -left-20 w-40 h-40 bg-primary-green/10 blur-[100px]" />
          
          <div className="relative z-10 space-y-6">
            <div className="mx-auto w-24 h-24 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-center">
              <Zap className="w-12 h-12 text-primary-green fill-primary-green/20" />
            </div>
            <div>
              <span className="text-primary-green text-[10px] font-black uppercase tracking-[0.4em] mb-4 block">Grama-Urja Network</span>
              <h1 className="text-5xl font-black text-white tracking-tighter font-display leading-tight">
                SMART GRID<br/>INTELLIGENCE
              </h1>
              <p className="text-white/40 mt-6 text-sm font-light leading-relaxed max-w-[240px] mx-auto">
                Crowdsourced power distribution mapping for rural productivity.
              </p>
            </div>
            
            <div className="pt-4">
              <button 
                id="login-button"
                onClick={signInWithGoogle}
                className="w-full py-5 bg-white text-black hover:bg-neutral-200 rounded-2xl font-black uppercase tracking-[0.2em] flex items-center justify-center gap-3 transition-all active:scale-[0.98] shadow-xl"
              >
                <Zap className="w-5 h-5 fill-current" />
                Establish Link
              </button>
            </div>
          </div>

          <div className="relative z-10 pt-10 border-t border-white/5">
            <div className="flex justify-center gap-4 text-[9px] font-black uppercase tracking-[0.2em] text-white/20">
               <span>Secure Channel</span>
               <span>•</span>
               <span>India Node</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-dark-bg text-white font-sans pb-20 selection:bg-primary-green selection:text-black">
      {/* Header */}
      <header className="bg-dark-bg border-b border-white/10 px-8 py-6 flex items-center justify-between sticky top-0 z-20">
        <div className="flex flex-col">
          <span className="text-primary-green text-[10px] font-bold tracking-[0.2em] uppercase mb-1 flex items-center gap-2">
            <div className="w-1.5 h-1.5 bg-primary-green rounded-full animate-pulse" />
            Grama-Urja • System Active
          </span>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-light tracking-tight font-display">
              {selectedZone?.name.split(' (')[0] || 'Smart Grid'} 
              <span className="text-white/40 ml-2">/ {selectedZone?.id.slice(0, 4) || 'Zone'}</span>
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <div className="hidden sm:block text-right">
            <p className="text-[10px] text-white/40 uppercase tracking-[0.2em]">Current User</p>
            <p className="text-sm font-medium">{user.displayName}</p>
          </div>
          <div className="flex items-center gap-3">
             <button 
              id="logout-button"
              onClick={() => signOut(auth)}
              className="p-3 border border-white/10 hover:border-white/30 rounded-full transition-all group"
            >
              <LogOut className="w-5 h-5 text-white/40 group-hover:text-white" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-8 space-y-12">
        {/* Zone Selector */}
        <section className="space-y-4 max-w-sm">
          <h2 className="text-[10px] font-black uppercase tracking-[0.3em] text-white/30 px-1 border-b border-white/10 pb-2">Location</h2>
          <div className="relative group">
            <select 
              id="zone-select"
              value={selectedZone?.id || ''}
              onChange={(e) => {
                const zone = zones.find(z => z.id === e.target.value);
                if (zone) setSelectedZone(zone);
              }}
              className="w-full bg-white/5 border border-white/10 hover:border-white/20 rounded-xl px-5 py-4 appearance-none font-medium text-lg focus:outline-none focus:ring-1 focus:ring-primary-green/50 transition-all cursor-pointer"
            >
              {zones.length === 0 && <option>No zones found</option>}
              {zones.map(z => (
                <option key={z.id} value={z.id} className="bg-dark-bg">{z.name}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-5 top-1/2 -translate-y-1/2 w-5 h-5 text-white/30 pointer-events-none group-hover:text-white/60 transition-colors" />
          </div>
        </section>

        {/* Power Status Card */}
        <AnimatePresence mode="wait">
          <motion.section
            key={selectedZone?.id || 'empty'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-px bg-white/10 rounded-3xl overflow-hidden shadow-2xl border border-white/5"
          >
            {/* Status Hero */}
            <div className="lg:col-span-8 bg-dark-bg p-12 flex flex-col justify-center min-h-[400px]">
               <div className="mb-10">
                <span className="inline-block px-4 py-1.5 bg-primary-green/10 text-primary-green text-[10px] font-black uppercase tracking-[0.2em] rounded-full border border-primary-green/20 mb-8">
                  Real-Time Community Data
                </span>
                <h2 className={cn(
                  "text-7xl sm:text-9xl leading-none font-black tracking-tighter mb-6 font-display break-words",
                  selectedZone?.status === 'ON' ? "text-primary-green" : "text-white/30"
                )}>
                  POWER IS {selectedZone?.status === 'ON' ? 'ON' : 'OFF'}
                </h2>
                <div className="flex items-center gap-4">
                  <div className="h-px w-12 bg-white/20"></div>
                  <p className="text-xl text-white/60 font-light italic">
                    Updated <span className="text-white font-medium">{selectedZone?.lastUpdated ? formatDistanceToNow(selectedZone.lastUpdated.toDate()) : 'long time'} ago</span> by {selectedZone?.updatedByEmail.split('@')[0]}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 mt-6">
                <button
                  id="toggle-power"
                  onClick={togglePower}
                  disabled={isUpdating}
                  className={cn(
                    "flex-1 py-6 rounded-2xl font-bold text-lg uppercase tracking-widest transition-all active:scale-[0.98] disabled:opacity-50",
                    selectedZone?.status === 'ON' 
                      ? "bg-transparent border border-white/20 text-white hover:bg-white/5" 
                      : "bg-white text-black hover:bg-neutral-200"
                  )}
                >
                  {isUpdating ? (
                    <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}><Power className="w-6 h-6 mx-auto" /></motion.div>
                  ) : (
                    selectedZone?.status === 'ON' ? 'Power is Gone' : 'I see Power'
                  )}
                </button>
              </div>
            </div>

            {/* AI Summary/Sidebar for Mobile + Desktop */}
            <div className="lg:col-span-4 bg-sidebar-bg p-8 flex flex-col border-l border-white/5">
              <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-white/30 mb-8 border-b border-white/10 pb-4">Zone Diagnostics</h3>
              
              <div className="space-y-6 flex-1">
                <div className="p-6 rounded-2xl bg-white/5 border border-white/10">
                   <div className="flex justify-between items-center mb-4">
                    <span className="text-white/40 text-[10px] font-bold uppercase tracking-wider">Active Status</span>
                    <div className={cn(
                      "w-2 h-2 rounded-full",
                      selectedZone?.status === 'ON' ? "bg-primary-green shadow-[0_0_10px_#00FF41]" : "bg-red-500"
                    )} />
                  </div>
                  <div className="text-4xl font-light font-mono tabular-nums mb-4 tracking-tighter">
                    {selectedZone?.status === 'ON' ? '230' : '000'}<span className="text-lg text-white/20 ml-1">V</span>
                  </div>
                  <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: selectedZone?.status === 'ON' ? '85%' : '0%' }}
                      className="bg-primary-green h-full"
                    />
                  </div>
                  <p className="text-[10px] text-white/40 mt-4 uppercase tracking-widest leading-relaxed">
                    Transformer load balanced for {selectedZone?.name.split(' (')[0]}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                   <div className="bg-white/5 p-4 rounded-xl border border-white/10 text-center">
                    <p className="text-[10px] text-white/40 uppercase tracking-widest mb-1 font-bold">Transformer</p>
                    <p className="text-base font-semibold font-mono">{selectedZone?.id.slice(-5).toUpperCase() || 'N/A'}</p>
                  </div>
                  <div className="bg-white/5 p-4 rounded-xl border border-white/10 text-center">
                    <p className="text-[10px] text-white/40 uppercase tracking-widest mb-1 font-bold">Confidence</p>
                    <p className="text-base font-semibold font-mono">98%</p>
                  </div>
                </div>
              </div>

              <div className="mt-12 bg-primary-green/5 border border-primary-green/20 p-5 rounded-2xl">
                <p className="text-primary-green text-[10px] font-black uppercase tracking-widest mb-3">Notification Center</p>
                <p className="text-xs text-white/70 leading-relaxed font-light italic">
                  Last grid update recorded at {selectedZone?.lastUpdated ? format(selectedZone.lastUpdated.toDate(), 'hh:mm a') : 'N/A'} for mapping.
                </p>
              </div>
            </div>
          </motion.section>
        </AnimatePresence>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Pump Timer / AI Section */}
          <section className="bg-sidebar-bg rounded-3xl border border-white/10 p-8 shadow-lg space-y-8 h-fit">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center border border-white/10">
                  <Droplets className="w-6 h-6 text-primary-green" />
                </div>
                <div>
                  <h3 className="text-xl font-bold tracking-tight font-display">Smart Pump Timer</h3>
                  <p className="text-[10px] text-white/40 uppercase tracking-widest mt-1">AI Calculation Engine</p>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 uppercase tracking-[0.2em] ml-1">Select Crop</label>
                  <select 
                    value={cropType}
                    onChange={(e) => setCropType(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-xl p-4 font-medium focus:ring-1 focus:ring-primary-green transition-all"
                  >
                    <option className="bg-dark-bg">Rice</option>
                    <option className="bg-dark-bg">Wheat</option>
                    <option className="bg-dark-bg">Sugarcane</option>
                    <option className="bg-dark-bg">Cotton</option>
                    <option className="bg-dark-bg">Vegetables</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-[0.2em] ml-1">Farm Area</label>
                    <input 
                      type="text" 
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-xl p-4 font-mono font-medium focus:ring-1 focus:ring-primary-green transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-[0.2em] ml-1">Soil Type</label>
                    <select 
                      value={soilType}
                      onChange={(e) => setSoilType(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-xl p-4 font-medium focus:ring-1 focus:ring-primary-green transition-all"
                    >
                      <option className="bg-dark-bg">Clay</option>
                      <option className="bg-dark-bg">Sandy</option>
                      <option className="bg-dark-bg">Loamy</option>
                      <option className="bg-dark-bg">Silt</option>
                    </select>
                  </div>
                </div>
              </div>

              <button
                id="get-advice"
                onClick={getPumpAdvice}
                disabled={pumpLoading}
                className="w-full py-5 bg-white text-black hover:bg-neutral-200 rounded-2xl font-black uppercase tracking-widest flex items-center justify-center gap-3 transition-all disabled:opacity-50"
              >
                {pumpLoading ? (
                  <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}><Timer className="w-6 h-6" /></motion.div>
                ) : (
                  <>
                    <Zap className="w-5 h-5 fill-current" />
                    Calculate Runtime
                  </>
                )}
              </button>

              {pumpAdvice && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="bg-primary-green/5 rounded-2xl p-6 border border-primary-green/20"
                >
                  <div className="flex items-center gap-2 text-primary-green text-[10px] font-black uppercase tracking-widest mb-4">
                    <AlertCircle className="w-4 h-4" />
                    Agricultural Intelligence
                  </div>
                  <div className="text-white/80 text-sm leading-relaxed font-light italic whitespace-pre-line">
                    {pumpAdvice}
                  </div>
                </motion.div>
              )}
            </div>
          </section>

          {/* Community Logs */}
          <section className="bg-sidebar-bg rounded-3xl border border-white/10 p-8 shadow-lg space-y-8 flex flex-col">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-xl font-bold flex items-center gap-4 font-display">
                  <History className="w-6 h-6 text-white/30" />
                  Grid Activity Feed
                </h3>
                <p className="text-[10px] text-white/40 uppercase tracking-widest mt-1">Community Reported Events</p>
              </div>
            </div>
            
            <div className="space-y-6 flex-1 overflow-y-auto max-h-[500px] pr-2 scrollbar-thin scrollbar-thumb-white/10">
              {logs.length === 0 ? (
                <div className="text-center py-20 space-y-4">
                  <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mx-auto border border-white/5">
                    <History className="w-10 h-10 text-white/10" />
                  </div>
                  <p className="text-white/20 font-bold uppercase tracking-widest text-xs">Waiting for events...</p>
                </div>
              ) : (
                logs.map((log, i) => (
                  <div key={log.id} className="flex gap-6 group relative">
                    {i !== logs.length - 1 && (
                      <div className="absolute left-[11px] top-6 bottom-0 w-px bg-white/5" />
                    )}
                    <div className="flex flex-col items-center relative z-10">
                      <div className={cn(
                        "w-[23px] h-[23px] rounded-full border-2 flex items-center justify-center bg-dark-bg transition-colors",
                        log.status === 'ON' ? "border-primary-green" : "border-white/20"
                      )}>
                        <div className={cn(
                          "w-1.5 h-1.5 rounded-full",
                          log.status === 'ON' ? "bg-primary-green animate-pulse" : "bg-white/40"
                        )} />
                      </div>
                    </div>
                    <div className="flex-1 pb-2">
                      <div className="flex justify-between items-start">
                        <p className="font-bold text-white tracking-tight text-base">
                          Power went <span className={log.status === 'ON' ? "text-primary-green" : "text-white/60"}>
                            {log.status}
                          </span>
                        </p>
                        <span className="text-[9px] font-black uppercase tracking-[0.2em] text-white/30 font-mono">
                          {log.timestamp ? format(log.timestamp.toDate(), 'HH:mm:ss') : 'LIVE'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-1">
                        <p className="text-[10px] text-white/40 font-light italic underline decoration-white/10">
                          {log.updatedByEmail.split('@')[0]}
                        </p>
                        <span className="text-[10px] text-white/20">
                          {log.timestamp ? formatDistanceToNow(log.timestamp.toDate(), { addSuffix: true }) : 'just now'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            
            <div className="pt-6 border-t border-white/10 mt-auto">
               <div className="flex items-center gap-3 text-white/30">
                  <div className="w-1 h-1 bg-primary-green rounded-full animate-ping" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em]">Verified Network node</span>
               </div>
            </div>
          </section>
        </div>
      </main>

      {/* Footer Info Bar */}
      <footer className="h-12 bg-black border-t border-white/10 flex items-center px-10 justify-between text-[10px] uppercase tracking-[0.2em] text-white/40 fixed bottom-0 left-0 right-0 z-30">
        <div className="flex gap-8 font-mono">
          <span>Lat: 18.5204° N</span>
          <span>Long: 73.8567° E</span>
        </div>
        <span className="hidden sm:block">Community Intelligence Network © 2026</span>
      </footer>

      {/* Floating Network Status */}
      <div className="fixed bottom-16 left-6 right-6 pointer-events-none z-30">
        <div className="max-w-4xl mx-auto flex justify-end">
          <motion.div 
            initial={{ x: 50, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            className="bg-black/80 backdrop-blur-xl border border-white/10 shadow-2xl rounded-2xl px-6 py-4 flex items-center gap-4 pointer-events-auto"
          >
             <div className="flex flex-col">
                <span className="text-[10px] font-black text-primary-green uppercase tracking-widest flex items-center gap-2">
                  <div className="w-1.5 h-1.5 bg-primary-green rounded-full shadow-[0_0_5px_#00FF41]" />
                  Active Users
                </span>
                <span className="text-xl font-light font-mono tracking-tighter">
                   {120 + Math.floor(Math.random() * 20)} <span className="text-[10px] text-white/30 uppercase tracking-widest ml-1 font-sans">Farmers</span>
                </span>
             </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
