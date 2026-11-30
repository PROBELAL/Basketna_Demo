#!/usr/bin/env bash
# Creates the labels and one starter issue per part of the project.
# Needs the GitHub CLI: https://cli.github.com  (run `gh auth login` once)
# Run from the repo folder:  bash .github/create-issues.sh
# Run it ONCE - running again creates duplicate issues.
set -euo pipefail

echo "Creating labels..."
gh label create "bug"          --color d73a4a --description "Something is broken"        --force
gh label create "enhancement"  --color a2eeef --description "New feature or improvement" --force
gh label create "task"         --color 0e8a16 --description "Assigned piece of work"     --force
gh label create "ci/cd"        --color 5319e7 --description "Pipelines and deployment"   --force
gh label create "FR-01 meals"  --color fbca04 --force
gh label create "FR-02 plan"   --color fbca04 --force
gh label create "FR-03 saved"  --color fbca04 --force
gh label create "FR-04 bmi"    --color fbca04 --force
gh label create "FR-05 shopping" --color fbca04 --force

new_issue () { gh issue create --title "$1" --label "$2" --body "$3"; }

echo "Creating issues..."

new_issue "[Task]: FR-01 Meals Catalog" "task,FR-01 meals" "Files: \`frontend/src/components/MealsCatalog/\`, \`/api/meals\` in \`backend/server.js\`

- [ ] List meals grouped by type (breakfast / lunch / dinner)
- [ ] Add a meal with name, type, price, calories, allergens
- [ ] Delete a meal
- [ ] Show the server's validation message on bad input
- [ ] Import \`mock-meals.json\` into the Meals collection

Done when: the FR-01 tests pass in CI and the tab works on the dashboard."

new_issue "[Task]: FR-02 Plan Generator" "task,FR-02 plan" "Files: \`frontend/src/components/PlanGenerator/\`, \`/api/generate-plan\`

- [ ] Generate a breakfast + lunch + dinner plan within the budget
- [ ] Hard allergen filter (case-insensitive)
- [ ] Regenerate gives a plan with different meals
- [ ] Clear message when the budget is too low

Done when: the FR-02 tests pass in CI and the tab works on the dashboard."

new_issue "[Task]: FR-03 Saved Plans" "task,FR-03 saved" "Files: \`frontend/src/components/SavedPlans/\`, \`/api/plans\`

- [ ] Save the current generated plan
- [ ] Totals computed on the server, not trusted from the frontend
- [ ] List saved plans, newest first
- [ ] Delete a saved plan

Done when: the FR-03 tests pass in CI and the tab works on the dashboard."

new_issue "[Task]: FR-04 BMI & Calories" "task,FR-04 bmi" "Files: \`frontend/src/components/BmiCalculator/\`, \`/api/calculations\`

- [ ] BMI = kg / m² with category (Underweight / Normal / Overweight / Obese)
- [ ] Daily calories (Mifflin-St Jeor average constant × 1.2)
- [ ] Show the last 10 calculations

Done when: the FR-04 tests pass in CI and the tab works on the dashboard."

new_issue "[Task]: FR-05 Shopping List" "task,FR-05 shopping" "Files: \`frontend/src/components/ShoppingList/\`, \`/api/shopping-lists\`

- [ ] Add items by name and estimated price
- [ ] Add the three meals of a saved plan
- [ ] Tick an item as purchased
- [ ] Remove an item
- [ ] Show the estimated total

Done when: the FR-05 tests pass in CI and the tab works on the dashboard."

new_issue "[Task]: Set up CI/CD and deployment" "task,ci/cd" "- [ ] Push the repo and check the **CI** workflow is green (Actions tab)
- [ ] Protect \`main\`: Settings → Branches → require the CI checks before merging
- [ ] After a merge to \`main\`, check the **CD** workflow published the image to GitHub Packages (ghcr.io)
- [ ] (Optional) Create a Render web service from the image, add \`MONGO_URI\` there, and save its deploy hook as the secret \`RENDER_DEPLOY_HOOK_URL\`
- [ ] Add the app's public URL to the README 

echo "Done."
