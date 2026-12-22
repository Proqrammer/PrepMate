import { HeroTry } from '@/sections/Landing/HeroTry';
import { InsideApp } from '@/sections/Landing/InsideApp';
import { StudyDay } from '@/sections/Landing/StudyDay';
import { EveningBefore } from '@/sections/Landing/EveningBefore';
import { Toolbox } from '@/sections/Landing/Toolbox';
import { Promises } from '@/sections/Landing/Promises';
import { Questions } from '@/sections/Landing/Questions';
import { StartBanner } from '@/sections/Landing/StartBanner';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useScrollReveal } from '@/hooks/useScrollReveal';
import styles from './Landing.module.scss';

export default function Landing() {
  useDocumentTitle(null);
  const page = useScrollReveal();
  return (
    <div ref={page} className={styles.page}>
      <HeroTry />
      <InsideApp />
      <StudyDay />
      <EveningBefore />
      <Toolbox />
      <Promises />
      <Questions />
      <StartBanner />
    </div>
  );
}
