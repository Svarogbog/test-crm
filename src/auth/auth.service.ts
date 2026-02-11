import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { RedisService } from '../redis/redis.service';

const TOKEN_TTL = 7200; // 2 hours in seconds

const ADMIN_USER = {
  id: 'admin-001',
  username: 'admin',
  password: bcrypt.hashSync('admin123', 10),
};

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private redisService: RedisService,
  ) {}

  async login(
    username: string,
    password: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    if (username !== ADMIN_USER.username) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(password, ADMIN_USER.password);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.buildTokens(ADMIN_USER.id, ADMIN_USER.username);
  }

  async refresh(
    refreshToken: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    let payload: { sub: string; username: string; session_id: string };
    try {
      payload = this.jwtService.verify(refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const key = `refresh_token:${payload.sub}:${payload.session_id}`;
    const stored = await this.redisService.get(key);
    if (!stored || stored !== refreshToken) {
      throw new UnauthorizedException('Refresh token expired or revoked');
    }

    // Delete old tokens
    await this.redisService.del(`access_token:${payload.sub}:${payload.session_id}`);
    await this.redisService.del(key);

    return this.buildTokens(payload.sub, payload.username);
  }

  async logout(payload: { sub: string; session_id: string }): Promise<{ message: string }> {
    await this.redisService.del(`access_token:${payload.sub}:${payload.session_id}`);
    await this.redisService.del(`refresh_token:${payload.sub}:${payload.session_id}`);
    return { message: 'Logged out successfully' };
  }

  async validateAccessToken(
    token: string,
  ): Promise<{ sub: string; username: string; session_id: string } | null> {
    let payload: { sub: string; username: string; session_id: string };
    try {
      payload = this.jwtService.verify(token);
    } catch {
      return null;
    }

    const key = `access_token:${payload.sub}:${payload.session_id}`;
    const stored = await this.redisService.get(key);
    if (!stored || stored !== token) {
      return null;
    }

    return payload;
  }

  private async buildTokens(
    userId: string,
    username: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    const sessionId = uuidv4();

    const accessToken = this.jwtService.sign(
      { sub: userId, username, session_id: sessionId },
      { expiresIn: '2h' },
    );

    const refreshToken = this.jwtService.sign(
      { sub: userId, username, session_id: sessionId, token_id: uuidv4() },
      { expiresIn: '2h' },
    );

    await this.redisService.set(
      `access_token:${userId}:${sessionId}`,
      accessToken,
      TOKEN_TTL,
    );
    await this.redisService.set(
      `refresh_token:${userId}:${sessionId}`,
      refreshToken,
      TOKEN_TTL,
    );

    return { access_token: accessToken, refresh_token: refreshToken };
  }
}
