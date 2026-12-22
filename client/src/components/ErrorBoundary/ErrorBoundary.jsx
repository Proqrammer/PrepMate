import { Component } from 'react';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { t } from '@/i18n';
import styles from './ErrorBoundary.module.scss';

/** Catches render errors and failed lazy-chunk loads so one broken view never blanks the app. */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(previousProps) {
    if (this.state.error && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error, info) {
    console.error('Unexpected UI error', error, info?.componentStack);
  }

  render() {
    if (this.state.error) {
      const chunkFailed = /Loading chunk|dynamically imported module|Importing a module script failed/i.test(
        this.state.error?.message ?? '',
      );
      return (
        <div className={styles.wrap}>
          <ErrorState
            title={t('crash.title')}
            message={
              chunkFailed
                ? t('crash.newVersion')
                : t('crash.unexpected')
            }
            onRetry={() => window.location.reload()}
          />
        </div>
      );
    }
    return this.props.children;
  }
}
