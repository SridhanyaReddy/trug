'use client';

import React, { useState, Suspense } from 'react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CartDrawer from '@/components/CartDrawer';
import AuthModal from '@/components/AuthModal';
import ProfileDrawer from '@/components/ProfileDrawer';
import MobileBottomNav from '@/components/MobileBottomNav';
import { useCart } from '@/context/CartContext';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { totalCartItemCount, isLoggedIn } = useCart();
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  return (
    <>
      <Header
        onOpenCart={() => setIsCartOpen(true)}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
      />
      <main className="flex-1 pb-20 md:pb-0">{children}</main>
      <Footer />

      {/* Zepto-Style Bottom Mobile Navigation Bar (Fixed for phones & small screens) */}
      <Suspense fallback={<nav className="md:hidden fixed bottom-0 inset-x-0 h-14 bg-white/95 border-t border-[#F1E6DC] z-30" />}>
        <MobileBottomNav
          totalCartItemCount={totalCartItemCount}
          isLoggedIn={isLoggedIn}
          onOpenCart={() => setIsCartOpen(true)}
          onOpenProfile={() => setIsProfileOpen(true)}
          onOpenAuth={() => setIsAuthOpen(true)}
        />
      </Suspense>

      {/* Slide-over Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        onOpenAuth={() => {
          setIsCartOpen(false);
          setIsAuthOpen(true);
        }}
      />

      {/* Slide-over Profile Drawer (Zepto Style) */}
      <ProfileDrawer
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        onOpenAuth={() => {
          setIsProfileOpen(false);
          setIsAuthOpen(true);
        }}
      />

      {/* Phone OTP Login Modal */}
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </>
  );
}
