import React, { useState } from 'react';
import { LogIn, Key, Mail } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Input } from '../common/Input';
import { Button } from '../common/Button';
import { Alert } from '../common/Alert';

export const SignInForm: React.FC = () => {
  const { login, setAuthModalView, authModal } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError('Please enter your email or username and password.');
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await login({ identifier, password });
    } catch (err: any) {
      setError(err.message || 'Invalid credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };



  return (
    <div className="space-y-4 text-left">
      {authModal.reason && (
        <Alert variant="warning" title="Action Required" message={authModal.reason} />
      )}

      {error && <Alert variant="error" title="Sign In Error" message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <Input
          label="Email or Username"
          placeholder="e.g. user@gmail.com or @username"
          leftIcon={<Mail className="w-4 h-4" />}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          required
        />

        <div className="space-y-1">
          <Input
            label="Password"
            placeholder="••••••••"
            isPassword
            leftIcon={<Key className="w-4 h-4" />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setAuthModalView('forgot-password')}
              className="text-xs text-amber-400 hover:underline cursor-pointer"
            >
              Forgot password?
            </button>
          </div>
        </div>

        <Button
          type="submit"
          variant="primary"
          fullWidth
          size="md"
          isLoading={isSubmitting}
          leftIcon={<LogIn className="w-4 h-4" />}
        >
          Sign In to BIRQ GEBEYA
        </Button>
      </form>

      {/* Switch to Sign Up */}
      <div className="text-center pt-2 text-xs text-slate-400 border-t border-slate-800">
        Don&apos;t have an account yet?{' '}
        <button
          type="button"
          onClick={() => setAuthModalView('signup')}
          className="text-amber-400 font-bold hover:underline cursor-pointer ml-1"
        >
          Create an Account
        </button>
      </div>


    </div>
  );
};
