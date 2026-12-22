import { Hero } from '@/sections/Hero/Hero';
import { Overview } from '@/sections/Overview/Overview';
import { HowItWorks } from '@/sections/HowItWorks/HowItWorks';
import { Features } from '@/sections/Features/Features';
import { PrivacyNote } from '@/sections/PrivacyNote/PrivacyNote';
import { Faq } from '@/sections/Faq/Faq';
import { CallToAction } from '@/sections/CallToAction/CallToAction';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useScrollReveal } from '@/hooks/useScrollReveal';
import styles from './Landing.module.scss';

export default function Landing() {
  useDocumentTitle(null);
  const page = useScrollReveal();
  return (
    <div ref={page} className={styles.page}>
      <Hero />
      <Overview />
      <HowItWorks />
      <Features />
      <PrivacyNote />
      <Faq />
      <CallToAction />
    </div>
  );
}
