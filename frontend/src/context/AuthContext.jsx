import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  // Restore authenticated session on initial app load
  useEffect(() => {
    let active = true;
    const checkAuth = async () => {
      try {
        const userData = await authService.getCurrentUser();
        if (active) {
          setUser(userData);
          setRole(userData.role);
        }
      } catch (err) {
        if (active) {
          setUser(null);
          setRole(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    checkAuth();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (username, password) => {
    setError(null);
    try {
      const data = await authService.login({ username, password });
      setUser({ username: data.username, role: data.role, userId: data.userId });
      setRole(data.role);

      if (data.role === 'ADMIN') {
        navigate('/adminhome');
      } else {
        navigate('/customerhome');
      }
      return data;
    } catch (err) {
      setError(err.message || 'Login failed');
      throw err;
    }
  }, [navigate]);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setUser(null);
      setRole(null);
      navigate('/login');
    }
  }, [navigate]);

  const register = useCallback(async (userData) => {
    setError(null);
    try {
      const response = await authService.register(userData);
      return response;
    } catch (err) {
      setError(err.message || 'Registration failed');
      throw err;
    }
  }, []);

  const value = useMemo(() => ({
    user,
    role,
    loading,
    error,
    isAuthenticated: !!user,
    isAdmin: role === 'ADMIN',
    isCustomer: role === 'CUSTOMER',
    login,
    logout,
    register,
    setUser,
  }), [user, role, loading, error, login, logout, register]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
