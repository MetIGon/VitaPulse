import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Home } from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';

export default function NotFoundPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="mesh-light flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-10 text-center text-ink">
      <Logo />
      <p className="mt-8 font-display text-[64px] font-extrabold leading-none tracking-tight text-forest dark:text-mint-300">404</p>
      <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight">Такой страницы нет</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
        Возможно, ссылка устарела или в адресе опечатка. Вернитесь на главную — там всё под рукой.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={() => navigate(-1)} className="btn btn-outline">
          <ArrowLeft className="h-4 w-4" />
          Назад
        </button>
        <Link to={user ? '/' : '/auth'} className="btn btn-primary">
          <Home className="h-4 w-4" />
          {user ? 'На главную' : 'Ко входу'}
        </Link>
      </div>
    </div>
  );
}
