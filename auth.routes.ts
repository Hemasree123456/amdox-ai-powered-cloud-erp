import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { hashPassword, verifyPassword, signAccessToken, signRefreshToken, verifyRefreshToken } from '../../utils/auth';
import { recordAuditLog } from '../../utils/audit';
import { requireAuth } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import crypto from 'crypto';

const router = Router();

const registerTenantSchema = z.object({
  tenantName: z.string().min(2),
  tenantDomain: z.string().min(3).toLowerCase(),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
});

/**
 * Bootstraps a brand-new tenant with its first TENANT_ADMIN user.
 * This is the "sign up your company" flow.
 */
router.post('/register-tenant', async (req, res, next) => {
  try {
    const body = registerTenantSchema.parse(req.body);

    const existing = await prisma.tenant.findUnique({ where: { domain: body.tenantDomain } });
    if (existing) {
      throw new AppError(409, 'A tenant with this domain already exists');
    }

    const passwordHash = await hashPassword(body.adminPassword);

    const tenant = await prisma.tenant.create({
      data: {
        name: body.tenantName,
        domain: body.tenantDomain,
        users: {
          create: {
            email: body.adminEmail.toLowerCase(),
            passwordHash,
            firstName: body.firstName,
            lastName: body.lastName,
            role: 'TENANT_ADMIN',
          },
        },
      },
      include: { users: true },
    });

    const adminUser = tenant.users[0];
    await recordAuditLog({
      tenantId: tenant.id,
      userId: adminUser.id,
      action: 'TENANT_CREATED',
      entityType: 'Tenant',
      entityId: tenant.id,
    });

    return res.status(201).json({
      message: 'Tenant created successfully',
      tenant: { id: tenant.id, name: tenant.name, domain: tenant.domain },
    });
  } catch (err) {
    return next(err);
  }
});

const loginSchema = z.object({
  tenantDomain: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(1),
});

/**
 * Tenant-scoped login. The tenant domain disambiguates users with the
 * same email across different tenants (each tenant has its own user space).
 */
router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);

    const tenant = await prisma.tenant.findUnique({ where: { domain: body.tenantDomain.toLowerCase() } });
    if (!tenant || !tenant.isActive) {
      throw new AppError(401, 'Invalid tenant, email, or password');
    }

    const user = await prisma.user.findUnique({
      where: { tenantId_email: { tenantId: tenant.id, email: body.email.toLowerCase() } },
    });
    if (!user || !user.isActive) {
      throw new AppError(401, 'Invalid tenant, email, or password');
    }

    const valid = await verifyPassword(body.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid tenant, email, or password');
    }

    const accessToken = signAccessToken({
      userId: user.id,
      tenantId: tenant.id,
      role: user.role,
      email: user.email,
    });
    const refreshToken = signRefreshToken(user.id);
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await recordAuditLog({
      tenantId: tenant.id,
      userId: user.id,
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
    });

    return res.json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
      tenant: { id: tenant.id, name: tenant.name, domain: tenant.domain },
    });
  } catch (err) {
    return next(err);
  }
});

const refreshSchema = z.object({ refreshToken: z.string() });

/**
 * Issues a new access token from a valid, non-revoked refresh token.
 * Implements refresh token rotation: the old token is revoked and a
 * fresh one issued on every use, limiting the blast radius of theft.
 */
router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const payload = verifyRefreshToken(refreshToken);
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

    const stored = await prisma.refreshToken.findFirst({
      where: { userId: payload.userId, tokenHash, revoked: false },
    });
    if (!stored || stored.expiresAt < new Date()) {
      throw new AppError(401, 'Refresh token invalid or expired');
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive) {
      throw new AppError(401, 'User not found or inactive');
    }

    // Rotate: revoke old, issue new
    await prisma.refreshToken.update({ where: { id: stored.id }, data: { revoked: true } });
    const newRefreshToken = signRefreshToken(user.id);
    const newTokenHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: newTokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const accessToken = signAccessToken({
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      email: user.email,
    });

    return res.json({ accessToken, refreshToken: newRefreshToken });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: { id: true, email: true, firstName: true, lastName: true, role: true, tenantId: true, mfaEnabled: true },
    });
    return res.json(user);
  } catch (err) {
    return next(err);
  }
});

export default router;
