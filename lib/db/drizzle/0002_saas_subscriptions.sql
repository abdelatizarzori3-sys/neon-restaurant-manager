-- SaaS plans and restaurant subscriptions. Apply only after backup and staging verification.
CREATE TABLE IF NOT EXISTS subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  monthly_price numeric(12,2) NOT NULL CHECK (monthly_price >= 0),
  currency text NOT NULL DEFAULT 'SAR',
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS restaurant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing','active','past_due','canceled','suspended')),
  billing_interval text NOT NULL DEFAULT 'month' CHECK (billing_interval IN ('month','year')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS restaurant_subscriptions_restaurant_idx ON restaurant_subscriptions(restaurant_id);
CREATE INDEX IF NOT EXISTS restaurant_subscriptions_status_idx ON restaurant_subscriptions(status);

INSERT INTO subscription_plans (code, name, monthly_price, currency, limits, features)
VALUES
 ('starter', 'البداية', 99, 'SAR', '{"branches":1,"teamMembers":2}', '["القائمة الرقمية","إدارة الطلبات","تقارير أساسية"]'),
 ('professional', 'الاحترافية', 199, 'SAR', '{"branches":1,"teamMembers":5}', '["كل مزايا البداية","المخزون والمصروفات","تقارير متقدمة"]'),
 ('advanced', 'المتقدمة', 349, 'SAR', '{"branches":5,"teamMembers":20}', '["كل مزايا الاحترافية","الفروع المتعددة","صلاحيات متقدمة"]')
ON CONFLICT (code) DO NOTHING;
