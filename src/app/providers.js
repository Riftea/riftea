// src/app/providers.js
'use client'

import React from 'react'
import { SessionProvider } from 'next-auth/react'
import ActivityPing from '@/components/ActivityPing'

export function Providers({ children, session }) {
  return (
    <SessionProvider session={session}>
      <ActivityPing />
      {children}
    </SessionProvider>
  )
}