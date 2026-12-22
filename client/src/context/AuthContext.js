import { createContext } from 'react';

/**
 * Value shape: { user, status: 'loading' | 'authenticated' | 'anonymous',
 *   login, register, logout, updateUser, deleteAccount }
 */
export const AuthContext = createContext(null);
