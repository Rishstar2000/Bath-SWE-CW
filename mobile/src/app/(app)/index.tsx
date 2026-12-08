import { View, Pressable, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Button, Card, Empty, LinkText, Loading, Meter, Notice, Screen, Section, Sticker, T } from '@/components/ui';
import { useApi } from '@/lib/useApi';
import { dayName, dayDate, expiryText, money, shortDate } from '@/lib/format';
import { chainName } from '@/lib/meta';
import { colors, radius, space } from '@/theme';

type Dashboard = {
  name: string;
  today: string;
  budget: { weeklyLimitPence: number; spentPence: number; remainingPence: number; weekStart: string; weekEnd: string };
  expiringThisWeek: { id: string; name: string; daysLeft: number; status: string; quantity: number; unit: string }[];
  pantryCount: number;
  todayMeals: { slot: string; recipeId: string | null; name: string | null; thumb?: string; leftovers: boolean; category?: string }[];
  hasPlan: boolean;
  planCostPence: number | null;
  unreadNotifications: number;
  preferredChain: string | null;
};

export default function Today() {
  const { data, error, loading, refreshing, refresh } = useApi<Dashboard>('/api/dashboard');
  const deals = useApi<{ discounts: Record<string, any[]> }>(data?.preferredChain ? `/api/food/discounts?chain=${data.preferredChain}` : null);
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  if (loading) return <Screen><Loading /></Screen>;
  if (!data) return <Screen title="Today"><Notice tone="error">{error ?? 'Could not load today.'}</Notice></Screen>;

  const b = data.budget;
  const urgent = data.expiringThisWeek.filter((i) => i.daysLeft <= 2);
  const summary = [
    b.remainingPence >= 0 ? `${money(b.remainingPence)} left to spend this week.` : `${money(-b.remainingPence)} over budget this week.`,
    urgent.length ? `${urgent.length} ${urgent.length === 1 ? 'thing' : 'things'} to use up in the next two days.` : 'Nothing in the fridge is about to go off.',
  ].join(' ');
  const chainDeals = data.preferredChain ? (deals.data?.discounts?.[data.preferredChain] ?? []) : [];

  return (
    <Screen
      title={`${dayName(data.today, true)} ${shortDate(data.today)}`}
      intro={summary}
      refreshing={refreshing}
      onRefresh={refresh}
      offline={data.offline}
      wide
      right={
        wide ? null : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: 10 }}>
            <LinkText label={data.unreadNotifications ? `Alerts (${data.unreadNotifications})` : 'Alerts'} onPress={() => router.push('/alerts')} />
            <LinkText label="You" onPress={() => router.push('/profile')} />
          </View>
        )
      }>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.xl, alignItems: 'flex-start' }}>
        <View style={{ flex: wide ? 1.35 : undefined, width: wide ? undefined : '100%' }}>
          <Card onPress={() => router.push('/budget')} accessibilityLabel="Open budget">
            <T v="smallStrong" color={colors.inkSoft}>
              Left this week
            </T>
            <T v="display" tabular color={b.remainingPence < 0 ? colors.beet : colors.ink} style={{ marginTop: 2 }}>
              {money(b.remainingPence)}
            </T>
            <View style={{ marginTop: space.md }}>
              <Meter value={b.spentPence} max={b.weeklyLimitPence} label="Budget spent" />
            </View>
            <T v="small" color={colors.inkSoft} style={{ marginTop: space.sm }} tabular>
              Spent {money(b.spentPence)} of {money(b.weeklyLimitPence)}. The week ends {dayDate(b.weekEnd)}.
            </T>
            {data.hasPlan && data.planCostPence != null ? (
              <T v="small" color={colors.inkSoft} tabular>
                This week's plan costs about {money(data.planCostPence)} to shop for.
              </T>
            ) : null}
          </Card>

          <Section title="On the menu today" action={data.hasPlan ? <LinkText label="Whole week" onPress={() => router.push('/plan')} /> : null}>
            {!data.hasPlan ? (
              <Empty
                title="No plan for this week yet"
                body="Scran picks meals that fit your budget and use up what's already in your fridge."
                action={<Button label="Plan my week" onPress={() => router.push('/plan')} />}
              />
            ) : (
              <View style={{ gap: space.sm }}>
                {data.todayMeals.map((m) =>
                  m.recipeId ? (
                    <Pressable
                      key={m.slot}
                      onPress={() => router.push(`/recipe/${m.recipeId}`)}
                      accessibilityRole="link"
                      style={({ hovered }: any) => [{ flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: hovered ? colors.inkFaint : colors.line, padding: space.sm }]}>
                      {m.thumb ? <Image source={`${m.thumb}/small`} style={{ width: 64, height: 64, borderRadius: radius.md }} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
                      <View style={{ flex: 1 }}>
                        <T v="small" color={colors.inkSoft}>
                          {m.slot}
                          {m.leftovers ? ', leftovers' : ''}
                        </T>
                        <T v="bodyStrong" numberOfLines={2}>
                          {m.name}
                        </T>
                      </View>
                    </Pressable>
                  ) : (
                    <View key={m.slot} style={{ padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line }}>
                      <T v="small" color={colors.inkSoft}>
                        {m.slot}: nothing planned. Use something from the pantry.
                      </T>
                    </View>
                  ),
                )}
              </View>
            )}
          </Section>
        </View>

        <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%' }}>
          <Section title="Use these up" style={wide ? { marginTop: 0 } : undefined} action={<LinkText label="Pantry" onPress={() => router.push('/pantry')} />}>
            {data.expiringThisWeek.length === 0 ? (
              <Empty
                title={data.pantryCount ? 'Nothing goes off this week' : 'Your pantry is empty'}
                body={data.pantryCount ? undefined : 'Add what’s in your fridge and Scran will plan meals around it.'}
                action={data.pantryCount ? undefined : <Button label="Add food" kind="secondary" small onPress={() => router.push('/pantry')} />}
              />
            ) : (
              <Card style={{ paddingVertical: space.xs }}>
                {data.expiringThisWeek.map((i, idx) => (
                  <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.md, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.sunk, gap: space.md }}>
                    <T v="body" style={{ flex: 1 }} numberOfLines={1}>
                      {i.name}
                    </T>
                    {i.daysLeft <= 0 ? (
                      <T v="smallStrong" color={colors.beet}>
                        {expiryText(i.daysLeft)}
                      </T>
                    ) : i.daysLeft <= 2 ? (
                      <Sticker small>{expiryText(i.daysLeft)}</Sticker>
                    ) : (
                      <T v="small" color={colors.inkSoft}>
                        {expiryText(i.daysLeft)}
                      </T>
                    )}
                  </View>
                ))}
              </Card>
            )}
          </Section>

          {data.preferredChain && chainDeals.length ? (
            <Section title={`Reduced at ${chainName(data.preferredChain)}`}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {chainDeals.slice(0, 6).map((d: any) => (
                  <View key={d.itemKey} style={{ backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space.md, width: wide ? '48%' : '47%' }}>
                    <T v="small" numberOfLines={1}>
                      {d.product}
                    </T>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 6 }}>
                      <Sticker small>{money(d.pence)}</Sticker>
                      <T v="tiny" color={colors.inkSoft} style={{ textDecorationLine: 'line-through' }} tabular>
                        {money(d.regularPence)}
                      </T>
                    </View>
                  </View>
                ))}
              </View>
              <T v="tiny" color={colors.inkSoft} style={{ marginTop: space.sm }}>
                Estimated from Scran's sample prices, checked {shortDate(chainDeals[0].asOf)}. Check the shelf before you buy.
              </T>
            </Section>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}
