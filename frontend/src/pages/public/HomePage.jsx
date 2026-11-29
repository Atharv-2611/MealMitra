import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useDonations } from '../../context/DonationContext';
import { Button } from '../../components/common/Button';
import { Badge, CategoryBadge } from '../../components/common/Badge';
import SpotlightCard from '../../components/reactbits/SpotlightCard';
import CountUp from '../../components/reactbits/CountUp';
import BlurText from '../../components/reactbits/BlurText';
import ShinyText from '../../components/reactbits/ShinyText';
import Magnet from '../../components/reactbits/Magnet';
import { getImpactStats } from '../../services/api';
import {
  HeartHandshake,
  ShieldCheck,
  Clock,
  ArrowRight,
  MapPin,
  CheckCircle2,
  Sparkles,
  TrendingUp,
  Truck,
  Leaf,
  Building2,
  UtensilsCrossed
} from 'lucide-react';

export const HomePage = () => {
  const { donations } = useDonations();
  const availableDonations = donations.filter((d) => d.status === 'available');
  const latestDonation = availableDonations[0] || null;

  const [impactStats, setImpactStats] = useState({
    mealsSaved: 0,
    completedDonations: 0,
    partnerKitchens: 0,
    verifiedShelters: 0,
    activeListings: 0
  });

  useEffect(() => {
    let isMounted = true;
    getImpactStats()
      .then((stats) => {
        if (isMounted && stats) {
          setImpactStats(stats);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="w-full">
      {/* ========================================================================= */}
      {/* 1. HERO SECTION (100vh / min-h-[calc(100vh-4rem)] with Atmospheric Mesh) */}
      {/* ========================================================================= */}
      <section className="relative overflow-hidden hero-mesh-bg border-b border-[#e3e8ee] min-h-[calc(100vh-4rem)] flex flex-col justify-center py-12 lg:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          {/* Hero 2-Column Grid: Left Content + Right Live Donation Activity Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left Column: Headline, Lead, CTAs, Key Trust Indicators */}
            <div className="lg:col-span-7">
              {/* Pill Eyebrow with ShinyText */}
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#eef0ff] border border-[#b9b9f9]/50 text-[#4434d4] text-[11px] font-medium tracking-wide uppercase mb-5 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-[#533afd] animate-pulse"></span>
                <ShinyText
                  text="Zero Food Waste • Verified Hunger Relief"
                  color="#4434d4"
                  shineColor="#ffffff"
                  speed={3}
                  className="font-medium tracking-wider"
                />
              </div>

              {/* Display XXL Headline with React Bits BlurText */}
              <div className="mb-5">
                <BlurText
                  text="Turn commercial surplus into immediate nourishment."
                  delay={40}
                  animateBy="words"
                  direction="top"
                  className="text-4xl sm:text-5xl lg:text-[46px] xl:text-[54px] font-light text-[#0d253d] tracking-[-0.035em] leading-[1.08]"
                />
              </div>

              {/* Body lead */}
              <p className="text-base sm:text-lg text-[#273951] font-light leading-relaxed mb-8 max-w-2xl">
                MealMitra connects commercial kitchens, caterers, and restaurants with certified shelters and NGOs in real-time. Safe, compliant, and dignified food redistribution in minutes.
              </p>

              {/* Primary & Secondary Pill CTAs with React Bits Magnet */}
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-8">
                <Magnet padding={40} magnetStrength={3}>
                  <Link to="/register">
                    <Button variant="primary" size="lg" icon={ArrowRight} spark>
                      Join the Network
                    </Button>
                  </Link>
                </Magnet>
                <Magnet padding={40} magnetStrength={3}>
                  <Link to="/login">
                    <Button variant="secondary" size="lg">
                      Explore Live Food Feed
                    </Button>
                  </Link>
                </Magnet>
              </div>

              {/* Key Trust Indicators */}
              <div className="pt-4 border-t border-[#e3e8ee]/80 flex flex-wrap items-center gap-5 sm:gap-8 text-xs text-[#64748d]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>100% FSSAI Safety Verified</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#533afd]" />
                  <span>Average 42-min pickup time</span>
                </div>
                <div className="flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4 text-[#ea2261]" />
                  <span>Completely Free for Nonprofits</span>
                </div>
              </div>
            </div>

            {/* Right Column: Live Donation Activity Card with Floating UI Elements (Desktop Only) */}
            <div className="hidden lg:flex lg:col-span-5 justify-center lg:justify-end">
              <div className="relative w-full max-w-[420px] animate-float-gentle">
                {latestDonation ? (
                  <>
                    {/* Floating UI Element 1: Top Notification Card */}
                    <div className="absolute -top-3.5 -left-2 sm:-left-4 z-20 animate-float-subtle-1">
                      <div className="inline-flex items-center gap-2 bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-[#e3e8ee] shadow-stripe-2 text-xs font-medium text-[#0d253d]">
                        <div className="w-5 h-5 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-600 flex items-center justify-center shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </div>
                        <span>Surplus listing active</span>
                      </div>
                    </div>

                    {/* Floating UI Element 2: Bottom Impact Indicator */}
                    <div className="absolute -bottom-3.5 -right-2 sm:-right-4 z-20 animate-float-subtle-2">
                      <div className="inline-flex items-center gap-2.5 bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-xl border border-[#e3e8ee] shadow-stripe-2">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center font-semibold text-xs tnum">
                          {latestDonation.quantity}
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#0d253d] tnum leading-tight">
                            {latestDonation.quantity} {latestDonation.unit || 'Portions'}
                          </p>
                          <p className="text-[10px] text-emerald-700 font-medium">
                            Awaiting Shelter Claim
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Main Donation Activity Card */}
                    <div className="relative z-10 bg-gradient-to-br from-white via-[#fdfcff] to-[#f3f0ff] border border-[#e3e8ee] rounded-2xl p-5 sm:p-6 shadow-stripe-2 hover:border-[#b9b9f9] transition-all duration-300">
                      {/* Status Indicator */}
                      <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#e3e8ee]/80">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-xs font-medium shadow-2xs">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                          <span>Available for Pickup</span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-[#64748d] tnum">
                          <Clock className="w-3.5 h-3.5 text-[#64748d]" />
                          <span>Expires {new Date(latestDonation.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </div>

                      {/* Restaurant & Food Header */}
                      <div className="flex items-start gap-3.5 py-4">
                        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0 border border-[#e3e8ee] bg-[#eef0ff] text-[#533afd] flex items-center justify-center shadow-2xs">
                          <UtensilsCrossed className="w-7 h-7" />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#533afd] uppercase tracking-wider mb-0.5">
                            <Building2 className="w-3 h-3" />
                            <span>Commercial Kitchen Partner</span>
                          </div>
                          <h3 className="text-base sm:text-lg font-medium text-[#0d253d] tracking-tight truncate">
                            {latestDonation.foodName}
                          </h3>
                          <div className="flex items-center gap-1.5 text-xs text-[#64748d] mt-0.5 font-light">
                            <MapPin className="w-3.5 h-3.5 text-[#533afd] shrink-0" />
                            <span className="truncate">{latestDonation.pickupAddress || 'Address on file'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Donation Details */}
                      <div className="grid grid-cols-3 gap-2 py-3 border-y border-[#e3e8ee]/80 text-center">
                        <div className="bg-white/80 rounded-lg p-2 border border-[#e3e8ee]/70 shadow-2xs">
                          <p className="text-[10px] uppercase tracking-wider text-[#64748d] font-semibold">Quantity</p>
                          <p className="text-xs sm:text-[13px] font-semibold text-[#0d253d] tnum mt-0.5 truncate">
                            {latestDonation.quantity} {latestDonation.unit || 'Portions'}
                          </p>
                        </div>
                        <div className="bg-white/80 rounded-lg p-2 border border-[#e3e8ee]/70 shadow-2xs">
                          <p className="text-[10px] uppercase tracking-wider text-[#64748d] font-semibold">Dietary</p>
                          <p className="text-xs sm:text-[13px] font-semibold text-emerald-700 mt-0.5 flex items-center justify-center gap-1 truncate">
                            <Leaf className="w-3 h-3 shrink-0" /> {latestDonation.dietary || latestDonation.category || 'Standard'}
                          </p>
                        </div>
                        <div className="bg-white/80 rounded-lg p-2 border border-[#e3e8ee]/70 shadow-2xs">
                          <p className="text-[10px] uppercase tracking-wider text-[#64748d] font-semibold">Category</p>
                          <p className="text-xs sm:text-[13px] font-semibold text-[#0d253d] mt-0.5 capitalize truncate">
                            {latestDonation.category || 'Cooked Meals'}
                          </p>
                        </div>
                      </div>

                      {/* Pickup Information */}
                      <div className="pt-3.5 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between bg-white/90 border border-[#b9b9f9]/50 rounded-xl px-3.5 py-2.5 shadow-2xs">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-[#eef0ff] text-[#533afd] flex items-center justify-center shrink-0">
                              <Truck className="w-3.5 h-3.5" />
                            </div>
                            <div>
                              <p className="text-xs font-medium text-[#0d253d] leading-tight">
                                Ready for Shelter Pickup
                              </p>
                              <p className="text-[11px] text-[#64748d] font-light">
                                Verified custody & dispatch verification
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-semibold uppercase tracking-wider bg-[#eef0ff] text-[#533afd] px-2 py-0.5 rounded-full border border-[#b9b9f9]/40">
                            Live
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs text-[#64748d] pt-1 px-1">
                          <span className="flex items-center gap-1.5 text-emerald-700 font-medium text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            FSSAI Safety Certified
                          </span>
                          <span className="text-[11px] text-[#533afd] font-medium">
                            Live Listing
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Floating UI Element 1: Network Active */}
                    <div className="absolute -top-3.5 -left-2 sm:-left-4 z-20 animate-float-subtle-1">
                      <div className="inline-flex items-center gap-2 bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-[#e3e8ee] shadow-stripe-2 text-xs font-medium text-[#0d253d]">
                        <div className="w-5 h-5 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-600 flex items-center justify-center shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </div>
                        <span>Network ready</span>
                      </div>
                    </div>

                    {/* Floating UI Element 2: Completed Rescues */}
                    <div className="absolute -bottom-3.5 -right-2 sm:-right-4 z-20 animate-float-subtle-2">
                      <div className="inline-flex items-center gap-2.5 bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-xl border border-[#e3e8ee] shadow-stripe-2">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center font-semibold text-xs tnum">
                          {impactStats.completedDonations}
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[#0d253d] tnum leading-tight">
                            {impactStats.completedDonations} Completed Rescues
                          </p>
                          <p className="text-[10px] text-emerald-700 font-medium">
                            Audited Handovers
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Network Readiness Card */}
                    <div className="relative z-10 bg-gradient-to-br from-white via-[#fdfcff] to-[#f3f0ff] border border-[#e3e8ee] rounded-2xl p-5 sm:p-6 shadow-stripe-2 hover:border-[#b9b9f9] transition-all duration-300">
                      <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#e3e8ee]/80">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-xs font-medium shadow-2xs">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                          <span>Network Live</span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-[#64748d]">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>FSSAI Compliant</span>
                        </div>
                      </div>

                      <div className="flex items-start gap-3.5 py-4">
                        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0 border border-[#e3e8ee] bg-[#eef0ff] text-[#533afd] flex items-center justify-center shadow-2xs">
                          <Building2 className="w-7 h-7" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#533afd] uppercase tracking-wider mb-0.5">
                            <span>Direct Urban Food Routing</span>
                          </div>
                          <h3 className="text-base sm:text-lg font-medium text-[#0d253d] tracking-tight">
                            Zero Food Waste Protocol
                          </h3>
                          <p className="text-xs text-[#64748d] mt-0.5 font-light">
                            Active pairing across restaurants and certified shelters
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 py-3 border-y border-[#e3e8ee]/80 text-center">
                        <div className="bg-white/80 rounded-lg p-2 border border-[#e3e8ee]/70 shadow-2xs">
                          <p className="text-[10px] uppercase tracking-wider text-[#64748d] font-semibold">Kitchens</p>
                          <p className="text-xs sm:text-[13px] font-semibold text-[#0d253d] tnum mt-0.5">
                            {impactStats.partnerKitchens}
                          </p>
                        </div>
                        <div className="bg-white/80 rounded-lg p-2 border border-[#e3e8ee]/70 shadow-2xs">
                          <p className="text-[10px] uppercase tracking-wider text-[#64748d] font-semibold">Shelters</p>
                          <p className="text-xs sm:text-[13px] font-semibold text-[#0d253d] tnum mt-0.5">
                            {impactStats.verifiedShelters}
                          </p>
                        </div>
                        <div className="bg-white/80 rounded-lg p-2 border border-[#e3e8ee]/70 shadow-2xs">
                          <p className="text-[10px] uppercase tracking-wider text-[#64748d] font-semibold">Meals Saved</p>
                          <p className="text-xs sm:text-[13px] font-semibold text-emerald-700 tnum mt-0.5">
                            {impactStats.mealsSaved}
                          </p>
                        </div>
                      </div>

                      <div className="pt-3.5 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between bg-white/90 border border-[#b9b9f9]/50 rounded-xl px-3.5 py-2.5 shadow-2xs">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-[#eef0ff] text-[#533afd] flex items-center justify-center shrink-0">
                              <Truck className="w-3.5 h-3.5" />
                            </div>
                            <div>
                              <p className="text-xs font-medium text-[#0d253d] leading-tight">
                                Automated Dispatch Ready
                              </p>
                              <p className="text-[11px] text-[#64748d] font-light">
                                Standing by for incoming food listings
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs text-[#64748d] pt-1 px-1">
                          <span className="flex items-center gap-1.5 text-emerald-700 font-medium text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Audited Ecosystem
                          </span>
                          <span className="text-[11px] text-[#533afd] font-medium">
                            Active
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Integrated Live Impact Metrics Bar in Hero Anchor */}
          <div className="mt-10 pt-6 border-t border-[#e3e8ee]/80">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#64748d]">
                Live Ecosystem Impact
              </span>
              <span className="text-xs text-emerald-600 font-medium flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>
                Real-Time Audited
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
              <div className="bg-white/90 backdrop-blur-sm border border-[#e3e8ee] rounded-xl p-5 shadow-stripe-1 hover:border-[#b9b9f9] transition-colors">
                <p className="text-[11px] font-semibold text-[#64748d] uppercase tracking-wider mb-1.5">
                  Meals Saved
                </p>
                <div className="text-2xl sm:text-3xl lg:text-4xl font-light text-[#0d253d] tracking-[-0.03em] tnum">
                  <CountUp to={impactStats.mealsSaved} duration={1.5} separator="," />
                </div>
                <p className="text-xs text-[#64748d] mt-1.5">
                  Completed verified pickups
                </p>
              </div>

              <div className="bg-white/90 backdrop-blur-sm border border-[#e3e8ee] rounded-xl p-5 shadow-stripe-1 hover:border-[#b9b9f9] transition-colors">
                <p className="text-[11px] font-semibold text-[#64748d] uppercase tracking-wider mb-1.5">
                  Completed Rescues
                </p>
                <div className="text-2xl sm:text-3xl lg:text-4xl font-light text-[#0d253d] tracking-[-0.03em] tnum">
                  <CountUp to={impactStats.completedDonations} duration={1.5} />
                </div>
                <p className="text-xs text-[#64748d] mt-1.5">
                  Total surplus handovers
                </p>
              </div>

              <div className="bg-white/90 backdrop-blur-sm border border-[#e3e8ee] rounded-xl p-5 shadow-stripe-1 hover:border-[#b9b9f9] transition-colors">
                <p className="text-[11px] font-semibold text-[#64748d] uppercase tracking-wider mb-1.5">
                  Partner Kitchens
                </p>
                <div className="text-2xl sm:text-3xl lg:text-4xl font-light text-[#0d253d] tracking-[-0.03em] tnum">
                  <CountUp to={impactStats.partnerKitchens} duration={1.5} />
                </div>
                <p className="text-xs text-[#64748d] mt-1.5">
                  Commercial donors & caterers
                </p>
              </div>

              <div className="bg-white/90 backdrop-blur-sm border border-[#e3e8ee] rounded-xl p-5 shadow-stripe-1 hover:border-[#b9b9f9] transition-colors">
                <p className="text-[11px] font-semibold text-[#64748d] uppercase tracking-wider mb-1.5">
                  Verified Shelters
                </p>
                <div className="text-2xl sm:text-3xl lg:text-4xl font-light text-[#0d253d] tracking-[-0.03em] tnum">
                  <CountUp to={impactStats.verifiedShelters} duration={1.5} />
                </div>
                <p className="text-xs text-[#64748d] mt-1.5">
                  Active distribution partners
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 2. LIVE AVAILABLE SURPLUS FEED PREVIEW (100vh / min-h-screen)              */}
      {/* ========================================================================= */}
      <section id="feed" className="min-h-screen flex flex-col justify-center py-16 lg:py-20 bg-white border-b border-[#e3e8ee]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          {/* Section Header */}
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#eef0ff] border border-[#b9b9f9]/50 text-[#533afd] text-[11px] font-medium tracking-wide uppercase mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-[#533afd] animate-pulse"></span>
                <span>Real-Time Food Feed</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-light text-[#0d253d] tracking-[-0.035em] leading-[1.1]">
                Surplus food actively awaiting pickup
              </h2>
              <p className="text-sm sm:text-base text-[#64748d] font-light mt-2 max-w-2xl leading-relaxed">
                Verified NGOs and community shelters can claim surplus batches in real-time. Automated route dispatch and FSSAI hygiene declarations attached to every listing.
              </p>
            </div>
            <Link to="/login" className="shrink-0">
              <Button variant="secondary" size="md">
                View Full Feed ({availableDonations.length} Active)
              </Button>
            </Link>
          </div>

          {/* Cards Grid or Genuine Empty State */}
          {availableDonations.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
              {availableDonations.slice(0, 3).map((donation) => (
                <SpotlightCard
                  key={donation.id}
                  spotlightColor="#533afd"
                  className="flex flex-col justify-between bg-white border border-[#e3e8ee] rounded-xl p-8 shadow-stripe-1 hover:border-[#b9b9f9] transition-all"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <CategoryBadge category={donation.category} />
                      <Badge variant="available">Available Now</Badge>
                    </div>

                    <h3 className="text-xl font-normal text-[#0d253d] tracking-tight mb-2">
                      {donation.foodName}
                    </h3>

                    <p className="text-sm text-[#64748d] font-light leading-relaxed mb-6 line-clamp-2">
                      {donation.description}
                    </p>

                    <div className="space-y-3 py-4 border-y border-[#e3e8ee] text-xs text-[#273951]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#64748d]">Quantity Available:</span>
                        <span className="font-semibold text-[#0d253d] tnum">
                          {donation.quantity} {donation.unit}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#64748d]">Prepared Timestamp:</span>
                        <span className="font-light tnum">
                          {new Date(donation.preparedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[#ea2261]">
                        <span className="font-medium">Safe Expiry Window:</span>
                        <span className="font-medium tnum">
                          {new Date(donation.expiresAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-[#64748d] mt-4">
                      <MapPin className="w-3.5 h-3.5 text-[#533afd] shrink-0" />
                      <span className="truncate">{donation.pickupAddress}</span>
                    </div>
                  </div>

                  <div className="mt-6 pt-2">
                    <Magnet padding={30} magnetStrength={3} wrapperClassName="w-full">
                      <Link to="/login" className="block w-full">
                        <Button variant="primary" size="sm" className="w-full">
                          Claim as Verified NGO
                        </Button>
                      </Link>
                    </Magnet>
                  </div>
                </SpotlightCard>
              ))}
            </div>
          ) : (
            <div className="bg-[#f6f9fc] border border-dashed border-[#e3e8ee] rounded-2xl p-10 sm:p-14 text-center max-w-xl mx-auto shadow-2xs">
              <div className="w-14 h-14 rounded-2xl bg-[#eef0ff] text-[#533afd] flex items-center justify-center mx-auto mb-4">
                <UtensilsCrossed className="w-7 h-7" />
              </div>
              <h3 className="text-xl font-medium text-[#0d253d] mb-2 tracking-tight">
                No Surplus Meals Currently Awaiting Pickup
              </h3>
              <p className="text-sm text-[#64748d] font-light leading-relaxed mb-6">
                Commercial kitchens post surplus batches as they become available. Verified shelters receive real-time notifications the moment a listing is created.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link to="/register">
                  <Button variant="primary" size="sm">
                    Register as Kitchen Partner
                  </Button>
                </Link>
                <Link to="/login">
                  <Button variant="secondary" size="sm">
                    Login to Portal
                  </Button>
                </Link>
              </div>
            </div>
          )}

          {/* Sub-note per DESIGN.md */}
          <p className="text-xs text-[#64748d] text-center mt-8 font-light">
            All surplus listings are backed by verified donor hygiene self-declarations and temperature safety guidelines. Free forever for certified charities.
          </p>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 3. ABOUT SECTION (100vh / min-h-screen with card-cream-band Charter)       */}
      {/* ========================================================================= */}
      <section id="about" className="min-h-screen flex items-center justify-center py-16 bg-[#f6f9fc] border-b border-[#e3e8ee]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            {/* Left Column: Mission Narrative & Capability Pillars */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#eef0ff] border border-[#b9b9f9]/50 text-[#533afd] text-[11px] font-medium tracking-wide uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-[#533afd]"></span>
                <span>Civic Infrastructure & Mission</span>
              </div>

              <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-light text-[#0d253d] tracking-[-0.035em] leading-[1.12]">
                Closing the loop between urban excess and urban hunger.
              </h2>

              <p className="text-base sm:text-lg text-[#273951] font-light leading-relaxed">
                Millions of nutritious meals are discarded daily from commercial kitchens, luxury hotels, and corporate cafeterias due to lack of coordination. Meanwhile, community shelters struggle with continuous food security.
              </p>

              <p className="text-sm sm:text-base text-[#64748d] font-light leading-relaxed">
                MealMitra replaces chaotic messages and manual phone calls with a structured, verified, and auditable network. We enforce hygiene declarations, expiry windows, and real-time dispatch so good food never goes to landfill.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                <div className="border-l-2 border-[#533afd] pl-4">
                  <h4 className="text-base font-semibold text-[#0d253d] tracking-tight">Speed & Precision</h4>
                  <p className="text-xs text-[#64748d] mt-1 font-light leading-relaxed">
                    Direct notification to certified NGOs within a 5 km radius for sub-45min arrival.
                  </p>
                </div>
                <div className="border-l-2 border-[#533afd] pl-4">
                  <h4 className="text-base font-semibold text-[#0d253d] tracking-tight">Safety First</h4>
                  <p className="text-xs text-[#64748d] mt-1 font-light leading-relaxed">
                    Mandatory prep timestamps, temperature guidance & FSSAI alignment.
                  </p>
                </div>
              </div>

              {/* Trust Indicators Row per DESIGN.md */}
              <div className="pt-4 border-t border-[#e3e8ee] flex flex-wrap items-center gap-6 text-xs text-[#64748d]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>FSSAI Safety Verified</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#533afd] shrink-0" />
                  <span>Sub-45 Min Hot Chain</span>
                </div>
                <div className="flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4 text-[#ea2261] shrink-0" />
                  <span>Zero Shelter Fees</span>
                </div>
              </div>
            </div>

            {/* Right Column: DESIGN.md card-cream-band feature interlude with SpotlightCard */}
            <div className="lg:col-span-6">
              <SpotlightCard
                spotlightColor="#9b6829"
                className="!bg-[#f5e9d4]/85 border border-[#e3e8ee] rounded-xl p-8 sm:p-10 shadow-stripe-1 space-y-6"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#9b6829] uppercase tracking-wider">
                    <Sparkles className="w-4 h-4 text-[#9b6829]" />
                    <ShinyText
                      text="The MealMitra Charter"
                      color="#9b6829"
                      shineColor="#ffffff"
                      speed={3}
                      className="font-semibold"
                    />
                  </div>
                  <span className="text-[10px] font-medium text-[#9b6829] bg-[#f5e9d4] px-2.5 py-0.5 rounded-full border border-[#9b6829]/30 uppercase tracking-wider">
                    Civic Guarantee
                  </span>
                </div>

                <h3 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight leading-snug">
                  "Surplus food is not waste — it is an unshared resource."
                </h3>

                <ul className="space-y-4 text-sm text-[#273951] font-light">
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#533afd] shrink-0 mt-0.5" />
                    <span>Free forever for registered charitable organizations, orphanages & shelters.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#533afd] shrink-0 mt-0.5" />
                    <span>Structured tax donation receipts and auditable ESG diversion metrics.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#533afd] shrink-0 mt-0.5" />
                    <span>Transparent custody tracking from restaurant dock to shelter dining table.</span>
                  </li>
                </ul>

                {/* Integrated Tabular Verification Strip */}
                <div className="grid grid-cols-3 gap-2 py-3.5 border-y border-[#9b6829]/25 text-center">
                  <div>
                    <span className="block text-lg sm:text-xl font-light text-[#0d253d] tnum">42 min</span>
                    <span className="text-[10px] text-[#64748d] uppercase tracking-wider">Avg Turnaround</span>
                  </div>
                  <div className="border-x border-[#9b6829]/25">
                    <span className="block text-lg sm:text-xl font-light text-emerald-700 tnum">100%</span>
                    <span className="text-[10px] text-[#64748d] uppercase tracking-wider">FSSAI Checked</span>
                  </div>
                  <div>
                    <span className="block text-lg sm:text-xl font-light text-[#533afd] tnum">₹0.00</span>
                    <span className="text-[10px] text-[#64748d] uppercase tracking-wider">Shelter Cost</span>
                  </div>
                </div>

                <div className="pt-2">
                  <Magnet padding={35} magnetStrength={3}>
                    <Link to="/register">
                      <Button variant="primary" size="md">
                        Get Your Organization Verified
                      </Button>
                    </Link>
                  </Magnet>
                </div>
              </SpotlightCard>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 4. HOW IT WORKS SECTION (100vh / min-h-screen)                             */}
      {/* ========================================================================= */}
      <section id="how-it-works" className="min-h-screen flex flex-col justify-center py-16 lg:py-20 bg-white border-b border-[#e3e8ee]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          {/* Section Header */}
          <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#64748d]">
              Simple 3-Step Process
            </span>
            <h2 className="text-3xl sm:text-4xl font-light text-[#0d253d] tracking-[-0.035em] leading-[1.1] mt-2 mb-3">
              How MealMitra operates seamlessly
            </h2>
            <p className="text-sm sm:text-base text-[#64748d] font-light leading-relaxed">
              A deterministic protocol engineered for speed, hygiene verification, and complete digital accountability.
            </p>
          </div>

          {/* 3 Step Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* Step 1 */}
            <SpotlightCard
              spotlightColor="#533afd"
              className="bg-white border border-[#e3e8ee] rounded-xl p-8 shadow-stripe-1 relative flex flex-col justify-between hover:border-[#b9b9f9] transition-all"
            >
              <div>
                <div className="w-10 h-10 rounded-full bg-[#f6f9fc] border border-[#e3e8ee] text-[#533afd] font-semibold flex items-center justify-center text-sm mb-6 tnum">
                  01
                </div>
                <h3 className="text-xl font-normal text-[#0d253d] tracking-tight mb-3">
                  Post Surplus in 60s
                </h3>
                <p className="text-sm text-[#64748d] font-light leading-relaxed">
                  When an event concludes or the kitchen has unsold prepared dishes, the restaurant enters food name, portion count, and expiry deadline with two taps.
                </p>
              </div>
              <div className="mt-8 pt-4 border-t border-[#e3e8ee]/80 text-xs text-[#533afd] font-medium flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                <span>Average listing time: 48 seconds</span>
              </div>
            </SpotlightCard>

            {/* Step 2 */}
            <SpotlightCard
              spotlightColor="#533afd"
              className="bg-white border border-[#e3e8ee] rounded-xl p-8 shadow-stripe-1 relative flex flex-col justify-between hover:border-[#b9b9f9] transition-all"
            >
              <div>
                <div className="w-10 h-10 rounded-full bg-[#eef0ff] border border-[#b9b9f9]/50 text-[#533afd] font-semibold flex items-center justify-center text-sm mb-6 tnum">
                  02
                </div>
                <h3 className="text-xl font-normal text-[#0d253d] tracking-tight mb-3">
                  Nearby Shelter Claims
                </h3>
                <p className="text-sm text-[#64748d] font-light leading-relaxed">
                  Verified NGOs in the immediate radius receive real-time alerts, review dietary specifics, and reserve the batch for their community.
                </p>
              </div>
              <div className="mt-8 pt-4 border-t border-[#e3e8ee]/80 text-xs text-emerald-600 font-medium flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>Instant broadcast within 5 km radius</span>
              </div>
            </SpotlightCard>

            {/* Step 3 */}
            <SpotlightCard
              spotlightColor="#533afd"
              className="bg-white border border-[#e3e8ee] rounded-xl p-8 shadow-stripe-1 relative flex flex-col justify-between hover:border-[#b9b9f9] transition-all"
            >
              <div>
                <div className="w-10 h-10 rounded-full bg-[#f6f9fc] border border-[#e3e8ee] text-[#533afd] font-semibold flex items-center justify-center text-sm mb-6 tnum">
                  03
                </div>
                <h3 className="text-xl font-normal text-[#0d253d] tracking-tight mb-3">
                  Hygienic Pickup & Distribution
                </h3>
                <p className="text-sm text-[#64748d] font-light leading-relaxed">
                  NGO volunteer arrives at the dispatch dock, verifies packaging integrity, confirms handover in the app, and serves hot food directly.
                </p>
              </div>
              <div className="mt-8 pt-4 border-t border-[#e3e8ee]/80 text-xs text-[#4434d4] font-medium flex items-center gap-1.5">
                <Truck className="w-4 h-4" />
                <span>Average door-to-table: 42 minutes</span>
              </div>
            </SpotlightCard>
          </div>

          {/* Quick Platform Entry Banner */}
          <div className="mt-12 p-8 rounded-xl bg-[#f6f9fc] border border-[#e3e8ee] flex flex-col sm:flex-row items-center justify-between gap-6 shadow-stripe-1">
            <div className="text-center sm:text-left">
              <h4 className="text-base sm:text-lg font-normal text-[#0d253d]">
                Ready to eliminate commercial food waste in your kitchen or city?
              </h4>
              <p className="text-xs sm:text-sm text-[#64748d] mt-1 font-light">
                Sign up takes less than 3 minutes. Zero onboarding or platform fees for charitable organizations.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Magnet padding={30} magnetStrength={3}>
                <Link to="/register">
                  <Button variant="primary" size="md" icon={ArrowRight} spark>
                    Get Started Now
                  </Button>
                </Link>
              </Magnet>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
