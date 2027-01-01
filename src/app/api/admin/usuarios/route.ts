import { NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import bcrypt from 'bcrypt';
import { validatePasswordSecurity } from '@/lib/validators/password';

const prisma = new PrismaClient();

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      { cookies: { getAll() { return cookieStore.getAll(); } } }
    );
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const userRole = user.user_metadata?.rol || 'propietario';
    const isAdmin = userRole === 'admin' || (user.email && user.email.includes('admin'));
    if (!isAdmin) return NextResponse.json({ error: 'Acceso denegado' }, { status: 403 });

    const usuarios = await prisma.usuario.findMany({
      include: {
        unidad: true
      },
      orderBy: {
        unidad: { numeroUf: 'asc' }
      }
    });

    return NextResponse.json(usuarios.map(u => ({
      id: u.id.toString(),
      username: u.nombreCompleto,
      email: u.email,
      rol: u.rol,
      numeroUf: u.unidad ? u.unidad.numeroUf : 0,
      unidadInfo: u.unidad ? `UF ${u.unidad.numeroUf} - ${u.unidad.pisoDepto}` : 'Sin Unidad'
    })));
  } catch (error) {
    console.error("GET Usuarios error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      { cookies: { getAll() { return cookieStore.getAll(); } } }
    );
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const userRole = user.user_metadata?.rol || 'propietario';
    const isAdmin = userRole === 'admin' || (user.email && user.email.includes('admin'));
    if (!isAdmin) return NextResponse.json({ error: 'Acceso denegado' }, { status: 403 });

    const { id, email, nombreCompleto, rol, unidadId, newPassword } = await request.json();

    if (newPassword) {
      const validation = validatePasswordSecurity(newPassword);
      if (!validation.isValid) {
        return NextResponse.json(
          {
            error:
              'La contraseña debe tener mínimo 6 caracteres e incluir mayúsculas, minúsculas, números y caracteres especiales (' +
              validation.errors.join(', ') +
              ').',
            detalles: validation.errors,
          },
          { status: 400 }
        );
      }
    }

    const usuarioPrevio = await prisma.usuario.findUnique({
      where: { id: BigInt(id) },
      include: { unidad: true },
    });

    const updateData: any = {};
    
    if (rol) updateData.rol = rol;
    if (email) updateData.email = email;
    if (nombreCompleto) updateData.nombreCompleto = nombreCompleto;
    
    let ufAsignadaNum: number | null = usuarioPrevio?.unidad?.numeroUf ?? null;
    if (unidadId !== undefined && unidadId !== null && unidadId !== '') {
      if (String(unidadId) === "0") {
        updateData.unidadId = null; // Solo Admin (sin unidad)
        ufAsignadaNum = null;
      } else {
        const ufNum = parseInt(String(unidadId));
        const uf = await prisma.unidad.findUnique({ where: { numeroUf: ufNum } });
        if (uf) {
          updateData.unidadId = uf.id;
          ufAsignadaNum = uf.numeroUf;
        }
      }
    }

    // Actualizar datos locales en Prisma
    const updatedUser = await prisma.usuario.update({
      where: { id: BigInt(id) },
      data: updateData,
      include: { unidad: true },
    });

    // Sincronizar rol_user en la unidad asignada (para RLS is_admin() en PostgreSQL)
    if (updatedUser.unidadId && rol) {
      await prisma.unidad.update({
        where: { id: updatedUser.unidadId },
        data: { rolUser: rol },
      });
    }

    // Sincronizar rol, nombre, numero_uf y (opcionalmente) clave en Supabase Auth
    if (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const supabaseAdmin = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
      );

      const oldEmail = usuarioPrevio?.email || updatedUser.email;
      const targetEmail = email || updatedUser.email;

      const { data: { users }, error: listError } = await supabaseAdmin.auth.admin.listUsers();
      if (!listError && users) {
        const authUser = users.find(
          (u) =>
            u.email &&
            (u.email.toLowerCase() === oldEmail.toLowerCase() ||
              u.email.toLowerCase() === targetEmail.toLowerCase())
        );

        const nextMetadata = {
          ...(authUser?.user_metadata || {}),
          rol: updatedUser.rol,
          nombre: updatedUser.nombreCompleto,
          numero_uf: ufAsignadaNum,
        };

        if (authUser) {
          const authPayload: any = {
            email: targetEmail,
            user_metadata: nextMetadata,
          };
          if (newPassword) authPayload.password = newPassword;

          const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
            authUser.id,
            authPayload
          );
          if (updateError) console.error("Error actualizando auth:", updateError);
        } else if (newPassword) {
          // Si el usuario no existe en Supabase Auth y se indicó contraseña, lo creamos
          const { error: createError } = await supabaseAdmin.auth.admin.createUser({
            email: targetEmail,
            password: newPassword,
            email_confirm: true,
            user_metadata: nextMetadata,
          });
          if (createError) console.error("Error creando auth:", createError);
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH Usuarios error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      { cookies: { getAll() { return cookieStore.getAll(); } } }
    );
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const userRole = user.user_metadata?.rol || 'propietario';
    const isAdmin = userRole === 'admin' || (user.email && user.email.includes('admin'));
    if (!isAdmin) return NextResponse.json({ error: 'Acceso denegado' }, { status: 403 });

    const { email, nombreCompleto, rol, unidadId } = await request.json();

    let uId = null;
    if (unidadId && unidadId !== "0") {
      const ufNum = parseInt(unidadId);
      const uf = await prisma.unidad.findUnique({ where: { numeroUf: ufNum } });
      if (uf) uId = uf.id;
    }

    const nuevoUsuario = await prisma.usuario.create({
      data: {
        email,
        nombreCompleto,
        rol,
        unidadId: uId
      }
    });

    return NextResponse.json({ success: true, id: nuevoUsuario.id.toString() });
  } catch (error) {
    console.error("POST Usuarios error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      { cookies: { getAll() { return cookieStore.getAll(); } } }
    );
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const userRole = user.user_metadata?.rol || 'propietario';
    const isAdmin = userRole === 'admin' || (user.email && user.email.includes('admin'));
    if (!isAdmin) return NextResponse.json({ error: 'Acceso denegado' }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'ID de usuario requerido' }, { status: 400 });
    }

    const usuarioObjetivo = await prisma.usuario.findUnique({
      where: { id: BigInt(id) },
    });

    if (!usuarioObjetivo) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });
    }

    // Seguridad: impedir que el administrador elimine su propia cuenta activa
    if (user.email && usuarioObjetivo.email.toLowerCase() === user.email.toLowerCase()) {
      return NextResponse.json(
        { error: 'No podés eliminar tu propia cuenta de administrador mientras estás conectado.' },
        { status: 400 }
      );
    }

    // 1. Eliminar de public.usuarios (las Unidades Funcionales físicas no se eliminan)
    await prisma.usuario.delete({
      where: { id: BigInt(id) },
    });

    // 2. Si está configurada la Service Role Key, revocar también el acceso en Supabase Auth
    if (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const supabaseAdmin = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
      );

      const { data: { users }, error: listError } = await supabaseAdmin.auth.admin.listUsers();
      if (!listError && users) {
        const authUser = users.find(
          (u) => u.email && u.email.toLowerCase() === usuarioObjetivo.email.toLowerCase()
        );
        if (authUser) {
          await prisma.unidad.updateMany({
            where: { userId: authUser.id },
            data: { userId: null },
          });
          const { error: deleteAuthErr } = await supabaseAdmin.auth.admin.deleteUser(authUser.id);
          if (deleteAuthErr) {
            console.error('Error eliminando usuario en Supabase Auth:', deleteAuthErr);
          }
        }
      }
    }

    return NextResponse.json({ success: true, message: 'Usuario eliminado correctamente.' });
  } catch (error) {
    console.error("DELETE Usuarios error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
