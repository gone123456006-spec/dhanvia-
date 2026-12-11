import { useCallback, useEffect, useState } from 'react'
import {
  ClientTestimonials,
  CompanyServices,
  ConsultationPage,
  FAQ,
  FeaturedMoneyServices,
  FloatingContactButtons,
  HeroBanner,
  IntroSplash,
  QuickLinks,
  RegistrationDetailPage,
  RegistrationOffer,
  RegistrationProcess,
  ServiceCatalog,
  ServiceDirectoryPage,
  SiteFooter,
  SiteHeader,
} from './components'
import { registrationServiceCategories } from './constants/data'
import { contactFaqs, homeFaqs, servicesFaqs } from './constants/faqs'
import { useScrollReveal } from './hooks/useScrollReveal'
import { TeamPortalPage } from './components/TeamPortalPage'

const INTRO_SEEN_KEY = 'dhanvia-intro-seen'

function shouldPlayIntro() {
  const path = window.location.pathname.replace(/\/$/, '')
  if (path === '/join-our-team' || path.startsWith('/join-our-team/')) return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  try {
    return sessionStorage.getItem(INTRO_SEEN_KEY) !== '1'
  } catch {
    return false
  }
}

/**
 * App
 * Root component — composes the full page layout from individual sections.
 * State that is shared across sections (selected registration service) lives here.
 */
function App() {
  const [selectedRegistrationService, setSelectedRegistrationService] = useState(() => {
    const selectedService = new URLSearchParams(window.location.search).get('service')
      ?? sessionStorage.getItem('selectedRegistrationService')
      ?? ''
    sessionStorage.removeItem('selectedRegistrationService')
    return selectedService
  })
  const [showIntro, setShowIntro] = useState(shouldPlayIntro)
  const [entered, setEntered] = useState(() => !showIntro)
  const handleIntroReveal = useCallback(() => setEntered(true), [])
  const handleIntroDone = useCallback(() => setShowIntro(false), [])

  useEffect(() => {
    if (!showIntro) return
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, '1')
    } catch {
      // Storage can be blocked; the intro simply plays again next load.
    }
  }, [showIntro])

  useScrollReveal(entered)

  const currentPath = window.location.pathname.replace(/\/$/, '')
  const isTeamPage = currentPath === '/join-our-team' || currentPath.startsWith('/join-our-team/')
  const isContactPage = currentPath === '/contact'
  const isRegistrationPage = currentPath === '/company-registration' || currentPath === '/registration-details'
  const isServicesPage = currentPath === '/services'
  const isInnerPage = isContactPage || isRegistrationPage || isServicesPage || isTeamPage
  const registrationCategory = new URLSearchParams(window.location.search).get('category')
    ?? 'Company Registration'

  function handleRegistrationServiceSelect(service: string, menu: string, category: string) {
    setSelectedRegistrationService(service)
    if (menu === 'Registrations' || menu === 'Compliance' || menu === 'IPR' || menu === 'Taxation') {
      const path = category === 'Company Registration' ? '/company-registration' : '/registration-details'
      window.location.href = `${path}?category=${encodeURIComponent(category)}&service=${encodeURIComponent(service)}`
      return
    }
    if (isInnerPage) {
      sessionStorage.setItem('selectedRegistrationService', service)
      window.location.href = '/#registration-consultation-form'
      return
    }
    document.getElementById('registration-consultation-form')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    })
  }

  function handleServiceCatalogApply(service: string) {
    if (registrationServiceCategories[0].services.includes(service)) {
      window.location.href = `/company-registration?service=${encodeURIComponent(service)}`
      return
    }
    setSelectedRegistrationService(service)
    document.getElementById('registration-consultation-form')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    })
  }

  return (
    <div className={`site-shell${entered ? ' is-entered' : ''}${isTeamPage ? ' is-partner-portal' : ''}`} id="top">
      {showIntro && <IntroSplash onReveal={handleIntroReveal} onDone={handleIntroDone} />}
      {!isTeamPage && (
        <SiteHeader
          onSelectService={handleRegistrationServiceSelect}
          isContactPage={isContactPage}
          isRegistrationPage={isRegistrationPage || isServicesPage}
        />
      )}

      <main className={isTeamPage ? 'partner-portal-main' : undefined}>
        {isTeamPage ? (
          <TeamPortalPage />
        ) : isContactPage ? (
          <>
            <ConsultationPage />
            <FAQ items={contactFaqs} />
          </>
        ) : isServicesPage ? (
          <>
            <ServiceDirectoryPage />
            <FAQ items={servicesFaqs} />
          </>
        ) : isRegistrationPage ? (
          <RegistrationDetailPage
            selectedService={selectedRegistrationService}
            onServiceChange={setSelectedRegistrationService}
            registrationCategory={registrationCategory}
          />
        ) : (
          <>
            <HeroBanner />
            <RegistrationProcess />

            <QuickLinks />

            <RegistrationOffer
              selectedService={selectedRegistrationService}
              onServiceChange={setSelectedRegistrationService}
            />

            <section className="company-services" aria-labelledby="company-services-title">
              <CompanyServices />
              <ServiceCatalog onApply={handleServiceCatalogApply} />
            </section>

            <FeaturedMoneyServices />

            <ClientTestimonials />

            <FAQ items={homeFaqs} />
          </>
        )}
      </main>

      {!isTeamPage && <SiteFooter isContactPage={isInnerPage} />}
      {!isTeamPage && <FloatingContactButtons />}
    </div>
  )
}

export default App
