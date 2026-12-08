// Likes and dislikes: a liked recipe is favoured in the next plan, a disliked one is never planned.
import { many, query } from '../db/index.js';

export async function feedbackFor(userId) {
  const rows = await many('SELECT recipe_id, liked FROM recipe_feedback WHERE user_id = $1', [userId]);
  return { liked: rows.filter((r) => r.liked).map((r) => r.recipe_id), disliked: rows.filter((r) => !r.liked).map((r) => r.recipe_id) };
}

export async function setFeedback(userId, recipeId, liked) {
  if (liked === null) {
    await query('DELETE FROM recipe_feedback WHERE user_id = $1 AND recipe_id = $2', [userId, recipeId]);
    return null;
  }
  await query(
    `INSERT INTO recipe_feedback (user_id, recipe_id, liked) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, recipe_id) DO UPDATE SET liked = $3, updated_at = now()`,
    [userId, recipeId, liked],
  );
  return liked;
}
