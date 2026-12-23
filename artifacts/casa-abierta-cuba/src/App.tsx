import { Route, Switch, useLocation } from 'wouter';
import { lazy, Suspense, useEffect } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { Layout } from '@/components/Layout';
import { StatusPage } from '@/pages/Status';
import { BlogPage } from '@/pages/Blog';
import { BlogPost } from '@/pages/BlogPost';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { useAuth } from '@/lib/auth';
import NotFound from '@/pages/not-found';
import { InformationPage } from '@/pages/information';

const Home = lazy(() => import('@/pages/Home'));
const BusinessDetail = lazy(() => import('@/pages/BusinessDetail'));
const Reservar = lazy(() => import('@/pages/Reservar'));
const ReservaCorta = lazy(() => import('@/pages/ReservaCorta'));
const Confirmar = lazy(() => import('@/pages/Confirmar'));
const Disponibilidad = lazy(() => import('@/pages/Disponibilidad'));
const Entrar = lazy(() => import('@/pages/Entrar'));
const MisSolicitudes = lazy(() => import('@/pages/MisSolicitudes'));
const Favoritos = lazy(() => import('@/pages/Favoritos'));
const Anfitrion = lazy(() => import('@/pages/Anfitrion'));
const Admin = lazy(() => import('@/pages/Admin'));
const Agencia = lazy(() => import('@/pages/Agencia'));
const Faq = lazy(() => import('@/pages/Faq'));
const PoliticaCancelacion = lazy(() => import('@/pages/PoliticaCancelacion'));
const Seguridad = lazy(() => import('@/pages/Seguridad'));
const ChatLead = lazy(() => import('@/pages/ChatLead'));
const Contacto = lazy(() => import('@/pages/Contacto'));
const Partners = lazy(() => import('@/pages/Partners'));
const ComoFunciona = lazy(() => import('@/pages/ComoFunciona'));
const ChatIA = lazy(() => import('@/pages/ChatIA'));
const Perfil = lazy(() => import('@/pages/Perfil'));
const UpdatePassword = lazy(() => import('@/pages/UpdatePassword'));
const PaymentSuccess = lazy(() => import('@/pages/PaymentSuccess'));
const PaymentCancel = lazy(() => import('@/pages/PaymentCancel'));
const Alojamientos = lazy(() => import('@/pages/sections/Alojamientos'));
const Gastronomia = lazy(() => import('@/pages/sections/Gastronomia'));
const Guias = lazy(() => import('@/pages/sections/Guias'));
const Taxis = lazy(() => import('@/pages/sections/Taxis'));
const Concierge = lazy(() => import('@/pages/sections/Concierge'));
const LGBTQ = lazy(() => import('@/pages/sections/LGBTQ'));
const Legal = lazy(() => import('@/pages/sections/Legal'));
const Verificacion = lazy(() => import('@/pages/Verificacion'));
const Eventos = lazy(() => import('@/pages/Eventos'));


function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location]);
  return null;
}

/** Muestra un splash mientras se restaura la sesión (evita parpadeos de rutas protegidas). */
function useSessionReady() {
  const { loading } = useAuth();
  return !loading;
}

/**
 * Lleva al formulario de contraseña cuando la URL trae un enlace de
 * recuperación de Supabase (`#access_token=…&type=recovery`).
 *
 * Sin esto el hash se ignoraba y el usuario aterrizaba en la portada ya con
 * sesión, sin ninguna forma de elegir su contraseña.
 */
function RecoveryRedirect() {
  const { passwordRecovery } = useAuth();
  const [location, navigate] = useLocation();
  useEffect(() => {
    if (passwordRecovery && location !== '/update-password') {
      navigate('/update-password', { replace: true });
    }
  }, [passwordRecovery, location, navigate]);
  return null;
}

export default function App() {
  const ready = useSessionReady();
  const [location] = useLocation();

  return (
    <Layout>
      <ScrollToTop />
      <RecoveryRedirect />
      {!ready ? (
        <div className="page-shell">
          <div className="empty-state">Cargando Casa Abierta…</div>
        </div>
      ) : (
        <Suspense fallback={<div className="page-shell"><div className="empty-state">Cargando...</div></div>}>
          {/* Si una vista lanza un error, se ve un aviso en vez de una página en blanco. */}
          <AppErrorBoundary key={location}>
            <Switch>
              <Route path="/" component={Home} />
              <Route path="/alojamientos" component={Alojamientos} />
              <Route path="/gastronomia" component={Gastronomia} />
              <Route path="/guias" component={Guias} />
              <Route path="/taxis" component={Taxis} />
              <Route path="/concierge" component={Concierge} />
              <Route path="/lgbtq" component={LGBTQ} />
              <Route path="/legal" component={Legal} />
              <Route path="/verificacion" component={Verificacion} />
              <Route path="/eventos" component={Eventos} />
              <Route path="/negocio/:id" component={BusinessDetail} />
              <Route path="/reservar/:id" component={Reservar} />
              <Route path="/r/:slug" component={ReservaCorta} />
              <Route path="/confirmar/:id" component={Confirmar} />
              <Route path="/disponibilidad/:token" component={Disponibilidad} />
              <Route path="/entrar" component={Entrar} />
              <Route path="/perfil" component={Perfil} />
              <Route path="/update-password" component={UpdatePassword} />
              <Route path="/solicitudes" component={MisSolicitudes} />
              <Route path="/favoritos" component={Favoritos} />
              <Route path="/anfitrion" component={Anfitrion} />
              <Route path="/admin" component={Admin} />
              <Route path="/agencia" component={Agencia} />
              <Route path="/faq" component={Faq} />
              <Route path="/politica-de-cancelacion" component={PoliticaCancelacion} />
              <Route path="/seguridad" component={Seguridad} />
              <Route path="/chat/:id" component={ChatLead} />
              <Route path="/contacto" component={Contacto} />
              <Route path="/operadores" component={Partners} />
              <Route path="/como-funciona" component={ComoFunciona} />
              <Route path="/status" component={StatusPage} />
              <Route path="/blog" component={BlogPage} />
              <Route path="/blog/:slug" component={BlogPost} />
              <Route path="/chat" component={ChatIA} />
              <Route path="/payment/success" component={PaymentSuccess} />
              <Route path="/payment/cancel" component={PaymentCancel} />
              <Route path="/about" component={() => <InformationPage kind="about" />} />
              <Route path="/privacy" component={() => <InformationPage kind="privacy" />} />
              <Route path="/terms" component={() => <InformationPage kind="terms" />} />
              <Route path="/providers" component={() => <InformationPage kind="providers" />} />
              <Route path="/antifraud" component={() => <InformationPage kind="antifraud" />} />
              <Route component={NotFound} />
            </Switch>
          </AppErrorBoundary>
        </Suspense>
      )}
      {/* Proxy propio (/va/* → Vercel) para que los adblockers no bloqueen el script. */}
      <Analytics scriptSrc="/va/script.js" viewEndpoint="/va/view" eventEndpoint="/va/event" />
    </Layout>
  );
}
