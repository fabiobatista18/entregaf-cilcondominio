import React from 'react';
import { User, UserRole } from '../types';
import { AuthPage } from './AuthPage';

interface LoginModalProps {
  onLoginSuccess: (user: User) => void;
  currentRole?: UserRole;
  initialMode?: 'LOGIN' | 'REGISTER';
}

export const LoginModal: React.FC<LoginModalProps> = ({ onLoginSuccess, initialMode = 'LOGIN', currentRole = 'MORADOR' }) => {
  return <AuthPage onLoginSuccess={onLoginSuccess} initialMode={initialMode} initialRole={currentRole} />;
};

