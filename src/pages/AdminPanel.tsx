import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useAppUpdate } from '@/hooks/useAppUpdate';
import { useAdmin, UserProfile } from '@/hooks/useAdmin';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/hooks/use-toast';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ArrowLeft, Shield, Users, CheckCircle, XCircle, Trash2, Eye, EyeOff,
  Loader2, ShieldCheck, Link, Plane, LogOut, UserPlus, KeyRound,
  Download, Upload, Sparkles, RefreshCw, Settings, Pencil,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { PasswordStrength, evaluatePassword, isPasswordStrong, generateStrongPassword } from '@/components/admin/PasswordStrength';
import { IssueReportsCard } from '@/components/admin/IssueReportsCard';
import { InformesCard } from '@/components/admin/InformesCard';
import { RecuperarDatosCard } from '@/components/admin/RecuperarDatosCard';
import { MeteoPendienteCard } from '@/components/admin/MeteoPendienteCard';
import { EspacioFotosCard } from '@/components/admin/EspacioFotosCard';
import { MudarFotosCard } from '@/components/admin/MudarFotosCard';
import { InterruptoresCard } from '@/components/admin/InterruptoresCard';

import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ConnectivityChip } from '@/components/ConnectivityChip';
import { getImpersonatedUser, setImpersonatedUser, clearImpersonatedUser } from '@/utils/adminImpersonation';

const AdminPanel: React.FC = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { updateAvailable } = useAppUpdate();
  const {
    isAdmin, loading, users, usersLoading, fetchUsers,
    approveUser, blockUser, deleteUser, toggleAdminRole,
    assignManagedUser, removeManagedUser, getUserTurnarounds,
    exportUserTurnarounds, importUserTurnarounds,
    createUser,
    changePassword,
    changeDisplayName,
    changeEmail,
    setUserModule,
    setPuertaAlternativa,
  } = useAdmin();

  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [turnaroundsDialog, setTurnaroundsDialog] = useState<{ userId: string; email: string } | null>(null);
  const [turnarounds, setTurnarounds] = useState<any[]>([]);
  const [turnaroundsLoading, setTurnaroundsLoading] = useState(false);
  const [manageDialog, setManageDialog] = useState<UserProfile | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [createDialog, setCreateDialog] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newModules, setNewModules] = useState<{ rampa: boolean; equipos: boolean }>({ rampa: true, equipos: false });
  const [createLoading, setCreateLoading] = useState(false);
  const [passwordDialog, setPasswordDialog] = useState<{ userId: string; email: string } | null>(null);
  // Edición de la ficha: nombre y correo de acceso.
  const [fichaDialog, setFichaDialog] = useState<{ userId: string; email: string; displayName: string } | null>(null);
  const [fichaNombre, setFichaNombre] = useState('');
  const [fichaCorreo, setFichaCorreo] = useState('');
  const [fichaGuardando, setFichaGuardando] = useState(false);
  const [newUserPassword, setNewUserPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [backupLoading, setBackupLoading] = useState<string | null>(null);
  const importFileRef = React.useRef<HTMLInputElement>(null);
  const [importTarget, setImportTarget] = useState<{ userId: string; email: string } | null>(null);
  const [arionUser, setArionUser] = useState('');
  const [arionPass, setArionPass] = useState('');
  const [arionStation, setArionStation] = useState('MAD');
  const [arionSaving, setArionSaving] = useState(false);
  const [arionSyncing, setArionSyncing] = useState(false);
  const [arionConfigured, setArionConfigured] = useState(false);
  const [arionUpdatedAt, setArionUpdatedAt] = useState<string | null>(null);
  const [arionConfigId, setArionConfigId] = useState<string | null>(null);
  const [lastArionSync, setLastArionSync] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('arion_config')
      .select('id, username, station_code, updated_at')
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setArionConfigured(true);
          setArionUpdatedAt(data.updated_at);
          setArionConfigId(data.id);
          setArionUser(data.username);
          if ((data as any).station_code) setArionStation((data as any).station_code);
        }
      });
  }, []);

  const handleSaveArionCredentials = async () => {
    if (!arionUser) return;
    if (!arionConfigured && !arionPass) return;
    const station = (arionStation || 'MAD').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(station)) {
      toast({ title: 'Estación inválida', description: 'Debe ser un código IATA de 3 letras (ej: MAD, BCN).', variant: 'destructive' });
      return;
    }
    setArionSaving(true);
    try {
      const payload: any = { username: arionUser, station_code: station, updated_by: user?.id, updated_at: new Date().toISOString() };
      if (arionPass) payload.password = arionPass;
      if (arionConfigId) payload.id = arionConfigId;
      const { data, error } = await supabase
        .from('arion_config')
        .upsert(payload, { onConflict: 'id' })
        .select('id, updated_at')
        .single();
      if (error) throw error;
      setArionConfigured(true);
      setArionConfigId(data.id);
      setArionUpdatedAt(data.updated_at);
      setArionStation(station);
      setArionPass('');
      toast({ title: 'Credenciales guardadas', description: `ARION configurado para estación ${station}.` });
    } catch (err: any) {
      toast({ title: 'Error al guardar', description: err.message, variant: 'destructive' });
    } finally {
      setArionSaving(false);
    }
  };


  const handleArionSync = async () => {
    setArionSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke('sync-arion-flights', {
        body: { force: true },
      });
      if (error) throw new Error(error.message);
      if ((data as any)?.error) throw new Error((data as any)?.message ?? (data as any).error);
      setLastArionSync(new Date().toISOString());
      toast({ title: 'Sincronización completada', description: `${(data as any)?.synced ?? 0} vuelos actualizados.` });
    } catch (err: any) {
      toast({ title: 'Error de sincronización', description: err.message ?? 'Revisa las credenciales ARION.', variant: 'destructive' });
    } finally {
      setArionSyncing(false);
    }
  };


  useEffect(() => {
    if (!loading && isAdmin) {
      fetchUsers();
    }
  }, [loading, isAdmin]);

  useEffect(() => {
    if (!loading && !isAdmin) {
      navigate('/');
    }
  }, [loading, isAdmin, navigate]);

  const handleApprove = async (userId: string) => {
    setActionLoading(userId);
    try {
      await approveUser(userId);
      toast({ title: 'Usuario aprobado' });
    } catch {
      toast({ title: 'Error', description: 'No se pudo aprobar el usuario', variant: 'destructive' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleBlock = async (userId: string, blocked: boolean) => {
    setActionLoading(userId);
    try {
      await blockUser(userId, blocked);
      toast({ title: blocked ? 'Usuario bloqueado' : 'Usuario desbloqueado' });
    } catch {
      toast({ title: 'Error', variant: 'destructive' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionLoading(deleteTarget);
    try {
      await deleteUser(deleteTarget);
      toast({ title: 'Usuario eliminado' });
    } catch {
      toast({ title: 'Error', description: 'No se pudo eliminar el usuario', variant: 'destructive' });
    } finally {
      setActionLoading(null);
      setDeleteTarget(null);
    }
  };

  const handleToggleAdmin = async (userId: string, isCurrentlyAdmin: boolean) => {
    setActionLoading(userId);
    try {
      await toggleAdminRole(userId, !isCurrentlyAdmin);
      toast({ title: !isCurrentlyAdmin ? 'Admin asignado' : 'Admin revocado' });
    } catch {
      toast({ title: 'Error', variant: 'destructive' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleViewTurnarounds = async (userId: string, email: string) => {
    setTurnaroundsDialog({ userId, email });
    setImpersonatedUser({ userId, email });
    setTurnaroundsLoading(true);
    try {
      const data = await getUserTurnarounds(userId);
      setTurnarounds(data);
    } catch {
      toast({ title: 'Error cargando escalas', variant: 'destructive' });
    } finally {
      setTurnaroundsLoading(false);
    }
  };

  // On mount, if we were impersonating a user before navigating to a turnaround,
  // re-open the dialog so the admin returns to the user's escalas list (not the user list root).
  useEffect(() => {
    if (loading || !isAdmin) return;
    const impersonated = getImpersonatedUser();
    if (impersonated && !turnaroundsDialog) {
      handleViewTurnarounds(impersonated.userId, impersonated.email);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, isAdmin]);

  const handleExportBackup = async (userId: string, email: string) => {
    setBackupLoading(userId);
    try {
      const count = await exportUserTurnarounds(userId, email);
      toast({ title: `Backup exportado: ${count} escalas` });
    } catch {
      toast({ title: 'Error al exportar', variant: 'destructive' });
    } finally {
      setBackupLoading(null);
    }
  };

  const handleImportBackup = async (file: File) => {
    if (!importTarget) return;
    setBackupLoading(importTarget.userId);
    try {
      const count = await importUserTurnarounds(file, importTarget.userId);
      toast({ title: `Importadas ${count} escalas para ${importTarget.email}` });
      // Refresh turnarounds if dialog is open
      if (turnaroundsDialog?.userId === importTarget.userId) {
        const data = await getUserTurnarounds(importTarget.userId);
        setTurnarounds(data);
      }
    } catch (err: any) {
      toast({ title: 'Error al importar', description: err.message, variant: 'destructive' });
    } finally {
      setBackupLoading(null);
      setImportTarget(null);
    }
  };

  const handleManageManagedUsers = async (adminProfile: UserProfile) => {
    setManageDialog(adminProfile);
  };
  const handleToggleManagedUser = async (adminUserId: string, managedUserId: string, isManaged: boolean) => {
    try {
      if (isManaged) {
        await removeManagedUser(adminUserId, managedUserId);
      } else {
        await assignManagedUser(adminUserId, managedUserId);
      }
    } catch {
      toast({ title: 'Error', variant: 'destructive' });
    }
  };

  const handleCreateUser = async () => {
    if (!newEmail || !newPassword) return;
    if (newPassword.length < 8) {
      toast({ title: 'La contraseña debe tener al menos 8 caracteres', variant: 'destructive' });
      return;
    }
    const modules: ('rampa' | 'equipos')[] = [];
    if (newModules.rampa) modules.push('rampa');
    if (newModules.equipos) modules.push('equipos');
    if (modules.length === 0) {
      toast({ title: 'Selecciona al menos un módulo', variant: 'destructive' });
      return;
    }
    setCreateLoading(true);
    try {
      await createUser(newEmail, newPassword, newDisplayName, modules);
      toast({ title: 'Usuario creado correctamente' });
      setCreateDialog(false);
      setNewEmail(''); setNewPassword(''); setNewDisplayName('');
      setNewModules({ rampa: true, equipos: false });
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setCreateLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const adminUsers = users.filter(u => u.roles.includes('admin'));
  const pendingUsers = users.filter(u => !u.approved && !u.blocked);
  const activeUsers = users.filter(u => u.approved && !u.blocked);
  const blockedUsers = users.filter(u => u.blocked);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className={cn("sticky z-50 bg-card/95 backdrop-blur border-b-2 border-border", updateAvailable ? "top-[40px]" : "top-0")}>
        <div className="container mx-auto px-2 py-4 sm:px-4">
          <div className="flex flex-col items-center gap-3">
            <div className="flex items-center gap-2 justify-center w-full">
              <ConnectivityChip />
          <ThemeToggle />
              <Shield className="h-6 w-6 text-destructive" />
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Panel de Administración</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Administrador: {user?.email}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <Button onClick={() => setCreateDialog(true)} className="gap-2">
                <UserPlus className="h-4 w-4" />
                Crear Usuario
              </Button>
              <Button variant="outline" onClick={() => navigate('/admin/catalogs')} className="gap-2">
                <Plane className="h-4 w-4" />
                Catálogos
              </Button>
              <Button variant="outline" onClick={() => navigate('/')}>
                Mis Escalas
              </Button>
              <Button variant="destructive" className="gap-2" onClick={() => { signOut(); navigate('/auth'); }}>
                <LogOut className="h-4 w-4" />
                Salir
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-2 py-6 space-y-6 sm:px-4">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card className="card-operational">
            <CardContent className="pt-6">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                <span className="text-2xl font-bold">{users.length}</span>
              </div>
              <p className="text-sm text-muted-foreground mt-1">Total usuarios</p>
            </CardContent>
          </Card>
          <Card className="card-operational">
            <CardContent className="pt-6">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-success" />
                <span className="text-2xl font-bold">{activeUsers.length}</span>
              </div>
              <p className="text-sm text-muted-foreground mt-1">Activos</p>
            </CardContent>
          </Card>
          <Card className="card-operational">
            <CardContent className="pt-6">
              <div className="flex items-center gap-2">
                <Loader2 className="h-5 w-5 text-warning" />
                <span className="text-2xl font-bold">{pendingUsers.length}</span>
              </div>
              <p className="text-sm text-muted-foreground mt-1">Pendientes</p>
            </CardContent>
          </Card>
          <Card className="card-operational">
            <CardContent className="pt-6">
              <div className="flex items-center gap-2">
                <XCircle className="h-5 w-5 text-destructive" />
                <span className="text-2xl font-bold">{blockedUsers.length}</span>
              </div>
              <p className="text-sm text-muted-foreground mt-1">Bloqueados</p>
            </CardContent>
          </Card>
        </div>

        {/* Reportes de fallos de la app */}
        {user && <IssueReportsCard adminUserId={user.id} />}

        {/*
          * Todos los informes, con escala y sin ella. Sustituye al apartado
          * de «informes sueltos», que enseñaba una tabla vacía mientras los
          * 11 informes de verdad estaban enterrados dentro de las escalas.
          */}
        <InformesCard usuarios={users} />

        <RecuperarDatosCard usuarios={users} />

        <MeteoPendienteCard />

        <EspacioFotosCard />
        <MudarFotosCard />

        <InterruptoresCard />

        {/* ARION Sync Management */}
        <Card className="card-operational">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plane className="h-5 w-5" />
              Sincronización ARION
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap text-sm">
              {arionConfigured ? (
                <>
                  <CheckCircle className="h-4 w-4 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Credenciales guardadas</span>
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4 text-destructive" />
                  <span className="text-muted-foreground">Sin credenciales configuradas</span>
                </>
              )}
              {arionUpdatedAt && (
                <span className="text-xs text-muted-foreground ml-2">
                  · Guardadas el {format(new Date(arionUpdatedAt), 'dd/MM/yyyy HH:mm', { locale: es })}
                </span>
              )}
              {lastArionSync && (
                <span className="text-xs text-muted-foreground ml-2">
                  · Última sync: {format(new Date(lastArionSync), 'dd/MM/yyyy HH:mm', { locale: es })}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Las credenciales se guardan cifradas en la base de datos. La función de sincronización inicia sesión en ARION en cada ejecución.
            </p>
            <div className="grid gap-3 max-w-sm">
              <div className="space-y-1">
                <Label htmlFor="arion-user">Usuario ARION</Label>
                <Input
                  id="arion-user"
                  type="text"
                  placeholder="Usuario"
                  value={arionUser}
                  onChange={(e) => setArionUser(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="arion-pass">Contraseña ARION</Label>
                <Input
                  id="arion-pass"
                  type="password"
                  placeholder={arionConfigured ? '•••••••• (introduce para cambiar)' : 'Contraseña'}
                  value={arionPass}
                  onChange={(e) => setArionPass(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="arion-station">Estación / Base ARION (IATA)</Label>
                <Input
                  id="arion-station"
                  type="text"
                  maxLength={3}
                  placeholder="MAD"
                  value={arionStation}
                  onChange={(e) => setArionStation(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                  autoComplete="off"
                  className="uppercase font-mono"
                />
                <p className="text-xs text-muted-foreground">
                  Código IATA de 3 letras (MAD, BCN, PMI, AGP, VLC...).
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Button
                  onClick={handleSaveArionCredentials}
                  disabled={arionSaving || !arionUser || (!arionConfigured && !arionPass)}
                  className="gap-1.5"
                >
                  {arionSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  Guardar credenciales
                </Button>
                <Button
                  variant="outline"
                  onClick={handleArionSync}
                  disabled={arionSyncing || !arionConfigured}
                  className="gap-1.5"
                >
                  {arionSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  Sincronizar ahora
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>



        {/* Pending approvals */}
        {pendingUsers.length > 0 && (
          <Card className="card-operational border-warning/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-warning">
                <Loader2 className="h-5 w-5" />
                Usuarios Pendientes de Aprobación ({pendingUsers.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Nombre</TableHead>
                    <TableHead>Registro</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingUsers.map(u => (
                    <TableRow key={u.id}>
                      <TableCell className="font-mono text-sm">{u.email}</TableCell>
                      <TableCell>{u.display_name || '-'}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {format(new Date(u.created_at), 'dd MMM yyyy', { locale: es })}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            size="sm"
                            onClick={() => handleApprove(u.user_id)}
                            disabled={actionLoading === u.user_id}
                            className="bg-success hover:bg-success/90"
                          >
                            {actionLoading === u.user_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4 mr-1" />}
                            Aprobar
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => setDeleteTarget(u.user_id)}
                            disabled={actionLoading === u.user_id}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* All Users */}
        <Card className="card-operational">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Todos los Usuarios ({users.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {usersLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : (
              /*
               * Tarjetas, no una tabla de seis columnas.
               *
               * En el móvil la tabla no cabía ni de lejos: se salía de la
               * pantalla y había que arrastrar a ciegas para llegar a los
               * botones. Cada usuario en su tarjeta usa todo el ancho y se
               * maneja con el pulgar.
               */
              <div className="divide-y divide-border">
                {users.map(u => {
                  const isSelf = u.user_id === user?.id;
                  const isUserAdmin = u.roles.includes('admin');

                  return (
                    <div key={u.id} className="space-y-3 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-mono text-sm">{u.email}</p>
                          {u.display_name && (
                            <p className="text-xs text-muted-foreground">{u.display_name}</p>
                          )}
                        </div>
                        {u.approved ? (
                          <Badge className="bg-success/20 text-success border-success/30">Aprobado</Badge>
                        ) : (
                          <Badge variant="secondary">Pendiente</Badge>
                        )}
                        {isUserAdmin && (
                          <Badge className="bg-destructive/20 text-destructive border-destructive/30">
                            <ShieldCheck className="h-3 w-3 mr-1" />Admin
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
                        <label className="flex items-center gap-2">
                          <Switch checked={isUserAdmin || u.modules.includes('rampa')} disabled={isUserAdmin || actionLoading === u.user_id} onCheckedChange={(v) => setUserModule(u.user_id, 'rampa', v).catch(() => toast({ title: 'Error', variant: 'destructive' }))} />
                          Rampa
                        </label>
                        <label className="flex items-center gap-2">
                          <Switch checked={isUserAdmin || u.modules.includes('equipos')} disabled={isUserAdmin || actionLoading === u.user_id} onCheckedChange={(v) => setUserModule(u.user_id, 'equipos', v).catch(() => toast({ title: 'Error', variant: 'destructive' }))} />
                          Equipos
                        </label>
                        {/*
                          Conexión alternativa: sólo para quien la necesita.

                          Su móvil entra por el servidor propio en vez de por
                          Cloudflare, que es lo que bloquean O2 y Movistar
                          durante el fútbol. Hay que concederla ANTES de que
                          el agente se quede bloqueado: una vez bloqueado, su
                          app no puede preguntar si la tiene.
                        */}
                        <label
                          className="flex items-center gap-2"
                          title="Su app saldrá por el servidor propio en lugar de por Cloudflare. Para agentes con O2 o Movistar, que lo bloquean durante los partidos. Se aplica la próxima vez que abran la app con conexión."
                        >
                          <Switch
                            checked={u.puerta_alternativa}
                            disabled={actionLoading === u.user_id}
                            onCheckedChange={(v) => setPuertaAlternativa(u.user_id, v)
                              .then(() => toast({
                                title: v ? 'Conexión alternativa concedida' : 'Conexión alternativa retirada',
                                description: 'Se aplica la próxima vez que abra la app con conexión.',
                              }))
                              .catch(() => toast({ title: 'Error', variant: 'destructive' }))}
                          />
                          Conexión alternativa
                        </label>
                        {!isSelf && (
                          <label className="flex items-center gap-2">
                            <Switch
                              checked={isUserAdmin}
                              onCheckedChange={() => handleToggleAdmin(u.user_id, isUserAdmin)}
                              disabled={actionLoading === u.user_id}
                            />
                            Admin
                          </label>
                        )}
                        {!isSelf && (
                          <label className="flex items-center gap-2">
                            <Switch
                              checked={u.blocked}
                              onCheckedChange={(blocked) => handleBlock(u.user_id, blocked)}
                              disabled={actionLoading === u.user_id}
                            />
                            Bloqueado
                          </label>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <Button variant="ghost" size="icon" title="Editar nombre y correo"
                          onClick={() => {
                            setFichaDialog({ userId: u.user_id, email: u.email, displayName: u.display_name ?? '' });
                            setFichaNombre(u.display_name ?? '');
                            setFichaCorreo(u.email);
                          }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Ver escalas"
                          onClick={() => handleViewTurnarounds(u.user_id, u.email)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Exportar backup"
                          disabled={backupLoading === u.user_id}
                          onClick={() => handleExportBackup(u.user_id, u.email)}>
                          {backupLoading === u.user_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                        </Button>
                        <Button variant="ghost" size="icon" title="Importar backup"
                          onClick={() => {
                            setImportTarget({ userId: u.user_id, email: u.email });
                            importFileRef.current?.click();
                          }}>
                          <Upload className="h-4 w-4" />
                        </Button>
                        {isUserAdmin && !isSelf && (
                          <Button variant="ghost" size="icon" title="Vincular usuarios"
                            onClick={() => handleManageManagedUsers(u)}>
                            <Link className="h-4 w-4" />
                          </Button>
                        )}
                        {!isSelf && (
                          <Button variant="ghost" size="icon" title="Cambiar contraseña"
                            onClick={() => setPasswordDialog({ userId: u.user_id, email: u.email })}>
                            <KeyRound className="h-4 w-4" />
                          </Button>
                        )}
                        {!isSelf && (
                          <Button variant="ghost" size="icon" title="Eliminar usuario"
                            className="ml-auto text-destructive hover:text-destructive"
                            onClick={() => setDeleteTarget(u.user_id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar usuario?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará el perfil del usuario. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Turnarounds dialog */}
      <Dialog open={!!turnaroundsDialog} onOpenChange={(open) => { if (!open) { setTurnaroundsDialog(null); clearImpersonatedUser(); } }}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Escalas de {turnaroundsDialog?.email}</DialogTitle>
            <DialogDescription>
              {turnarounds.length} escalas encontradas
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mb-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => turnaroundsDialog && handleExportBackup(turnaroundsDialog.userId, turnaroundsDialog.email)}
              disabled={backupLoading === turnaroundsDialog?.userId || turnarounds.length === 0}
            >
              {backupLoading === turnaroundsDialog?.userId ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Download className="h-4 w-4 mr-1" />}
              Exportar Backup
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (turnaroundsDialog) {
                  setImportTarget({ userId: turnaroundsDialog.userId, email: turnaroundsDialog.email });
                  importFileRef.current?.click();
                }
              }}
            >
              <Upload className="h-4 w-4 mr-1" />
              Importar Backup
            </Button>
          </div>
          {turnaroundsLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : turnarounds.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No hay escalas registradas</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vuelo</TableHead>
                  <TableHead>Aerolínea</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {turnarounds.map((t: any) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-mono font-bold">{t.flight_number}</TableCell>
                    <TableCell>{t.airline}</TableCell>
                    <TableCell>{format(new Date(t.date), 'dd MMM yyyy', { locale: es })}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/turnaround/${t.id}`)}
                      >
                        <Eye className="h-4 w-4 mr-1" /> Ver/Editar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
      </Dialog>

      {/* Manage users dialog */}
      <Dialog open={!!manageDialog} onOpenChange={() => setManageDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vincular usuarios a {manageDialog?.email}</DialogTitle>
            <DialogDescription>
              Selecciona qué usuarios puede administrar este admin.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            {users
              .filter(u => u.user_id !== manageDialog?.user_id)
              .map(u => {
                const isManaged = u.managed_by.includes(manageDialog?.user_id || '');
                return (
                  <div key={u.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-secondary/30">
                    <Checkbox
                      checked={isManaged}
                      onCheckedChange={() =>
                        manageDialog && handleToggleManagedUser(manageDialog.user_id, u.user_id, isManaged)
                      }
                    />
                    <div>
                      <p className="text-sm font-medium">{u.email}</p>
                      <p className="text-xs text-muted-foreground">{u.display_name || 'Sin nombre'}</p>
                    </div>
                  </div>
                );
              })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create user dialog */}
      <Dialog open={createDialog} onOpenChange={setCreateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Crear nuevo usuario</DialogTitle>
            <DialogDescription>
              El usuario se creará con email confirmado. Podrás aprobarlo después.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-email">Email *</Label>
              <Input
                id="new-email"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="usuario@ejemplo.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-password">Contraseña *</Label>
              <Input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-name">Nombre (opcional)</Label>
              <Input
                id="new-name"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="Nombre del usuario"
              />
            </div>
            <div className="space-y-2">
              <Label>Módulos asignados *</Label>
              <div className="flex flex-col gap-2 border rounded-md p-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox checked={newModules.rampa} onCheckedChange={(v) => setNewModules(p => ({ ...p, rampa: !!v }))} />
                  <span className="text-sm">Registro de Escalas (Rampa)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox checked={newModules.equipos} onCheckedChange={(v) => setNewModules(p => ({ ...p, equipos: !!v }))} />
                  <span className="text-sm">Control de Equipos</span>
                </label>
              </div>
            </div>
            <Button
              onClick={handleCreateUser}
              disabled={createLoading || !newEmail || !newPassword}
              className="w-full"
            >
              {createLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <UserPlus className="h-4 w-4 mr-2" />}
              Crear Usuario
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Ficha del usuario: nombre y correo de acceso */}
      <Dialog open={!!fichaDialog} onOpenChange={() => { if (!fichaGuardando) setFichaDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar usuario</DialogTitle>
            <DialogDescription>
              Nombre y correo de acceso de {fichaDialog?.email}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ficha-nombre">Nombre</Label>
              <Input
                id="ficha-nombre"
                value={fichaNombre}
                onChange={(e) => setFichaNombre(e.target.value)}
                placeholder="Nombre y apellido"
                maxLength={60}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ficha-correo">Correo de acceso</Label>
              <Input
                id="ficha-correo"
                type="email"
                value={fichaCorreo}
                onChange={(e) => setFichaCorreo(e.target.value)}
                placeholder="nombre@dominio.com"
                className="font-mono text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Es el correo con el que esta persona inicia sesión. El cambio es inmediato y queda
                dado por válido: no se le envía ningún correo de confirmación, así que avísale tú.
              </p>
            </div>
            <Button
              className="w-full gap-2"
              disabled={fichaGuardando || !fichaNombre.trim() || !fichaCorreo.trim()}
              onClick={async () => {
                if (!fichaDialog) return;
                setFichaGuardando(true);
                try {
                  const nombreCambia = fichaNombre.trim() !== (fichaDialog.displayName ?? '').trim();
                  const correoCambia = fichaCorreo.trim().toLowerCase() !== fichaDialog.email.toLowerCase();
                  if (nombreCambia) await changeDisplayName(fichaDialog.userId, fichaNombre);
                  if (correoCambia) await changeEmail(fichaDialog.userId, fichaCorreo);
                  toast({
                    title: nombreCambia || correoCambia ? 'Usuario actualizado' : 'Sin cambios',
                    description: correoCambia ? 'Avisa al usuario de su nuevo correo de acceso.' : undefined,
                  });
                  setFichaDialog(null);
                } catch (err: any) {
                  toast({ title: 'Error', description: err.message, variant: 'destructive' });
                } finally {
                  setFichaGuardando(false);
                }
              }}
            >
              {fichaGuardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pencil className="h-4 w-4" />}
              Guardar cambios
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Change password dialog */}
      <Dialog open={!!passwordDialog} onOpenChange={() => { setPasswordDialog(null); setNewUserPassword(''); setShowNewPassword(false); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cambiar contraseña</DialogTitle>
            <DialogDescription>
              Nueva contraseña para {passwordDialog?.email}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="change-password">Nueva contraseña *</Label>
              <div className="relative">
                <Input
                  id="change-password"
                  type={showNewPassword ? 'text' : 'password'}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                  aria-label={showNewPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => { setNewUserPassword(generateStrongPassword(14)); setShowNewPassword(true); }}
                className="w-full gap-2"
              >
                <Sparkles className="h-4 w-4" />
                Generar contraseña segura
              </Button>
              <PasswordStrength password={newUserPassword} />
            </div>
            <Button
              onClick={async () => {
                if (!passwordDialog || !newUserPassword) return;
                setPasswordLoading(true);
                try {
                  await changePassword(passwordDialog.userId, newUserPassword);
                  toast({ title: 'Contraseña actualizada' });
                  setPasswordDialog(null);
                  setNewUserPassword('');
                  setShowNewPassword(false);
                } catch (err: any) {
                  toast({ title: 'Error', description: err.message, variant: 'destructive' });
                } finally {
                  setPasswordLoading(false);
                }
              }}
              disabled={passwordLoading || !isPasswordStrong(evaluatePassword(newUserPassword))}
              className="w-full"
            >
              {passwordLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <KeyRound className="h-4 w-4 mr-2" />}
              Cambiar Contraseña
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Hidden file input for import */}
      <input
        type="file"
        ref={importFileRef}
        accept=".json,.zip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImportBackup(file);
          e.target.value = '';
        }}
      />
    </div>
  );
};

export default AdminPanel;
