import { MiddlewareConsumer, Module, NestModule, RequestMethod } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "./prisma/prisma.module.js";
import { RedisModule } from "./redis/redis.module.js";
import { TenantModule } from "./tenant/tenant.module.js";
import { HostTenantMiddleware } from "./tenant/host-tenant.middleware.js";
import { RequestContextMiddleware } from "./tenant/request-context.middleware.js";
import { AuthModule } from "./auth/auth.module.js";
import { PublicModule } from "./public/public.module.js";
import { CmsModule } from "./cms/cms.module.js";
import { OnboardingModule } from "./internal/onboarding.module.js";
import { HealthModule } from "./health/health.module.js";
import { RateLimitModule } from "./rate-limit/rate-limit.module.js";
import { AdminModule } from "./admin/admin.module.js";
import { BillingModule } from "./billing/billing.module.js";
import { ContactModule } from "./contact/contact.module.js";
import { AccountModule } from "./account/account.module.js";
import { RegistrationModule } from "./registration/registration.module.js";
import { RetentionModule } from "./retention/retention.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    RedisModule,
    RateLimitModule,
    HealthModule,
    TenantModule,
    AuthModule,
    PublicModule,
    CmsModule,
    OnboardingModule,
    AdminModule,
    BillingModule,
    ContactModule,
    AccountModule,
    RetentionModule,
    RegistrationModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Opens the AsyncLocalStorage frame every request uses — must run before
    // anything that calls TenantContextService.update (see its class comment).
    consumer.apply(RequestContextMiddleware).forRoutes({ path: "*", method: RequestMethod.ALL });

    // /cms/* gets tenant identity from JwtAuthGuard, except login (no JWT
    // yet) which resolves it from the submitted subdomain — see AuthService.
    consumer.apply(HostTenantMiddleware).forRoutes({ path: "public/*", method: RequestMethod.ALL });
  }
}
