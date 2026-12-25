import React, { Suspense, lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'

import ProtectedRoutes from './ProtectedRoutes'
import DashboardLayout from '../components/layout/DashboardLayout'
import AuthLayout from '../components/layout/AuthLayout'
import RouteLoader from '../components/shared/RouteLoader'

import Login from '../pages/auth/Login'
import SignUp from '../pages/auth/Signup'

// Route-level code splitting so heavier pages load cleanly with Evolexa's full/workspace loader
const LandingPage = lazy(() => import('../pages/LandingPage'))
const OAuthCallback = lazy(() => import('../pages/auth/OAuthCallback'))
const NotFound = lazy(() => import('../pages/NotFound'))
const Dashboard = lazy(() => import('../pages/dashboard/Dashboard'))
const Profile = lazy(() => import('../pages/dashboard/Profile'))
const Applications = lazy(() => import('../pages/dashboard/Applications'))
const Network = lazy(() => import('../pages/dashboard/Network'))
const JobSearch = lazy(() => import('../pages/dashboard/JobSearch'))
const Insights = lazy(() => import('../pages/dashboard/Insights'))
const CareerStrategist = lazy(() => import('../pages/dashboard/CareerStrategist'))
const DocsPage = lazy(() => import('../pages/docs/DocsPage'))

const AppRoutes = () => {
  return (
      <Routes>
        <Route
          path='/'
          element={
            <Suspense fallback={<RouteLoader variant="fullscreen" label="Opening Evolexa..." />}>
              <LandingPage />
            </Suspense>
          }
        />

        <Route
          path='/docs'
          element={
            <Suspense fallback={<RouteLoader variant="fullscreen" label="Opening Documentation..." sublabel="Product & technical reference" />}>
              <DocsPage />
            </Suspense>
          }
        />
        <Route
          path='/docs/:moduleSlug'
          element={
            <Suspense fallback={<RouteLoader variant="fullscreen" label="Opening Documentation..." sublabel="Product & technical reference" />}>
              <DocsPage />
            </Suspense>
          }
        />
        <Route
          path='/docs/:moduleSlug/:pageSlug'
          element={
            <Suspense fallback={<RouteLoader variant="fullscreen" label="Opening Documentation..." sublabel="Product & technical reference" />}>
              <DocsPage />
            </Suspense>
          }
        />

        <Route path='/auth' element={<Navigate to='/login' replace />} />

        {/* Shared split-screen auth shell keeps backdrop/branding rock-solid during Login <-> Signup */}
        <Route element={<AuthLayout />}>
          <Route path='/signup' element={<SignUp />} />
          <Route path='/login' element={<Login />} />
        </Route>

        <Route
          path='/oauth/callback'
          element={
            <Suspense fallback={<RouteLoader variant="fullscreen" label="Completing sign-in..." />}>
              <OAuthCallback />
            </Suspense>
          }
        />

        <Route
          element={
            <ProtectedRoutes>
              <DashboardLayout />
            </ProtectedRoutes>
          }
        >
          <Route path='/dashboard' element={<Dashboard />} />
          <Route path='/profile' element={<Profile />} />
          <Route path='/applications' element={<Applications />} />
          <Route path='/network' element={<Network />} />
          <Route path='/jobsearch' element={<JobSearch />} />
          <Route path='/insights' element={<Insights />} />
          <Route path='/career-strategist' element={<CareerStrategist />} />
        </Route>

        <Route
          path='*'
          element={
            <Suspense fallback={<RouteLoader variant="fullscreen" label="Checking route..." />}>
              <NotFound />
            </Suspense>
          }
        />
      </Routes>
  )
}

export default AppRoutes
